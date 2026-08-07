import { useState, useEffect, useRef, useCallback } from 'react';

function extractYouTubeId(url) {
  if (!url) return null;
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /^([a-zA-Z0-9_-]{11})$/,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}

function extractDailymotionId(url) {
  if (!url) return null;
  const m = url.match(/dailymotion\.com\/(?:video|embed\/video)\/([a-zA-Z0-9]+)/);
  return m ? m[1] : null;
}

export default function VideoPlayer({ roomId, videoUrl, hasControl, getSocket }) {
  const playerRef = useRef(null);
  const containerRef = useRef(null);
  const lastStateRef = useRef(null);
  const lastTimeRef = useRef(0);
  const isUpdatingRef = useRef(false);
  const seekTimeoutRef = useRef(null);
  const hasControlRef = useRef(hasControl);
  const [playerReady, setPlayerReady] = useState(false);
  const [currentUrl, setCurrentUrl] = useState(videoUrl || '');
  const [inputUrl, setInputUrl] = useState(videoUrl || '');

  const ytId = extractYouTubeId(currentUrl);
  const dmId = extractDailymotionId(currentUrl);

  // Keep hasControlRef in sync
  useEffect(() => {
    hasControlRef.current = hasControl;
  }, [hasControl]);

  // ─── Send action to peers ──────────────────────────────────────────────
  const sendAction = useCallback((action, time) => {
    if (isUpdatingRef.current) return;
    isUpdatingRef.current = true;
    try {
      getSocket().emit('video-action', { roomId, action, time });
    } catch {}
    setTimeout(() => { isUpdatingRef.current = false; }, 300);
  }, [roomId, getSocket]);

  // ─── State change handler ──────────────────────────────────────────────
  const handleStateChange = useCallback((event) => {
    if (isUpdatingRef.current) return;
    if (!hasControlRef.current) return;

    const state = event.data;
    const player = playerRef.current;
    if (!player) return;

    let currentTime;
    try { currentTime = player.getCurrentTime(); } catch { return; }

    if (state === 1) { // PLAYING
      if (lastStateRef.current === 2 || lastStateRef.current === null) {
        // Was buffering or first play → play action
        sendAction('play', currentTime);
      } else if (lastStateRef.current === 1) {
        // Was already playing → possible seek (time jumped)
        const timeDiff = Math.abs(currentTime - lastTimeRef.current);
        if (timeDiff > 1.5) {
          sendAction('seek', currentTime);
        }
      }
      lastTimeRef.current = currentTime;
    } else if (state === 2) { // PAUSED
      sendAction('pause', currentTime);
      lastTimeRef.current = currentTime;
    } else if (state === 3) { // BUFFERING - could be seek
      clearTimeout(seekTimeoutRef.current);
      seekTimeoutRef.current = setTimeout(() => {
        const p = playerRef.current;
        if (!p) return;
        try {
          const newTime = p.getCurrentTime();
          const timeDiff = Math.abs(newTime - lastTimeRef.current);
          if (timeDiff > 1.0) {
            sendAction('seek', newTime);
            lastTimeRef.current = newTime;
          }
        } catch {}
      }, 150);
    }

    lastStateRef.current = state;
  }, [sendAction]);

  // ─── YouTube IFrame API ────────────────────────────────────────────────
  useEffect(() => {
    if (!ytId) return;

    let destroyed = false;
    let checkInterval = null;

    const createPlayer = () => {
      if (destroyed || !window.YT || !window.YT.Player) return false;
      const playerDiv = document.getElementById('yt-player');
      if (!playerDiv) return false;

      // Destroy existing
      if (playerRef.current) {
        try { playerRef.current.destroy(); } catch {}
        playerRef.current = null;
      }

      try {
        playerRef.current = new window.YT.Player('yt-player', {
          videoId: ytId,
          playerVars: {
            autoplay: 0,
            controls: 1,
            modestbranding: 1,
            rel: 0,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (!destroyed) setPlayerReady(true);
            },
            onStateChange: handleStateChange,
          },
        });
      } catch (err) {
        console.warn('[Video] Failed to create player:', err);
        return false;
      }
      return true;
    };

    // Load API if needed
    if (!window.YT) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.id = 'yt-api-script';
      document.head.appendChild(tag);
    }

    // Set global callback
    window.onYouTubeIframeAPIReady = () => {
      createPlayer();
    };

    // Try creating immediately, or poll
    if (window.YT && window.YT.Player) {
      createPlayer();
    } else {
      checkInterval = setInterval(() => {
        if (createPlayer()) clearInterval(checkInterval);
      }, 300);
      setTimeout(() => {
        if (checkInterval) clearInterval(checkInterval);
      }, 15000);
    }

    return () => {
      destroyed = true;
      if (checkInterval) clearInterval(checkInterval);
      if (playerRef.current) {
        try { playerRef.current.destroy(); } catch {}
        playerRef.current = null;
      }
      setPlayerReady(false);
      lastStateRef.current = null;
      lastTimeRef.current = 0;
    };
  }, [ytId, handleStateChange]);

  // ─── Listen for remote state ───────────────────────────────────────────
  useEffect(() => {
    if (!roomId) return;
    const s = getSocket();

    const handler = ({ action, time }) => {
      const player = playerRef.current;
      if (!player) return;

      isUpdatingRef.current = true;
      try {
        switch (action) {
          case 'play':
            player.seekTo(time, true);
            setTimeout(() => {
              try { player.playVideo(); } catch {}
            }, 100);
            break;
          case 'pause':
            player.seekTo(time, true);
            setTimeout(() => {
              try { player.pauseVideo(); } catch {}
            }, 100);
            break;
          case 'seek':
            player.seekTo(time, true);
            break;
        }
      } catch {}
      lastTimeRef.current = time;
      lastStateRef.current = action === 'play' ? 1 : action === 'pause' ? 2 : lastStateRef.current;
      setTimeout(() => { isUpdatingRef.current = false; }, 600);
    };

    s.on('video-state', handler);
    return () => s.off('video-state', handler);
  }, [roomId, getSocket]);

  // ─── Set URL from room ─────────────────────────────────────────────────
  useEffect(() => {
    if (videoUrl && videoUrl !== currentUrl) {
      setCurrentUrl(videoUrl);
      setInputUrl(videoUrl);
      setPlayerReady(false);
      lastStateRef.current = null;
      lastTimeRef.current = 0;
    }
  }, [videoUrl]);

  // ─── Handle URL set ────────────────────────────────────────────────────
  const handleSetUrl = () => {
    const url = inputUrl.trim();
    if (url) {
      setCurrentUrl(url);
      setPlayerReady(false);
      lastStateRef.current = null;
      lastTimeRef.current = 0;
    }
  };

  return (
    <div className="bg-dark-card rounded-xl overflow-hidden border border-dark-border">
      {/* URL Input */}
      <div className="p-2 sm:p-3 border-b border-dark-border flex gap-2">
        <input
          type="text"
          className="input-field text-sm flex-1 min-w-0"
          value={inputUrl}
          onChange={(e) => setInputUrl(e.target.value)}
          placeholder="Paste YouTube or Dailymotion URL..."
          onKeyDown={(e) => e.key === 'Enter' && handleSetUrl()}
        />
        <button onClick={handleSetUrl} className="btn-primary text-sm whitespace-nowrap px-3">
          Load
        </button>
      </div>

      {/* Player */}
      <div ref={containerRef} className="relative w-full bg-black" style={{ paddingBottom: '56.25%' }}>
        <div className="absolute inset-0">
          {ytId ? (
            <div id="yt-player" className="w-full h-full" />
          ) : dmId ? (
            <iframe
              src={`https://www.dailymotion.com/embed/video/${dmId}`}
              className="w-full h-full border-0"
              allowFullScreen
              allow="autoplay; fullscreen"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-gray-500 bg-dark-bg">
              <div className="text-4xl sm:text-6xl mb-3">📺</div>
              <p className="text-sm sm:text-base text-center px-4">
                Paste a YouTube or Dailymotion URL above to start watching
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
