import { useState, useEffect, useRef, useCallback } from 'react';
import Peer from 'peerjs';

export default function VoiceChat({ roomId, user, getSocket }) {
  const [muted, setMuted] = useState(true);
  const [peers, setPeers] = useState([]); // [{ peerId, user, stream }]
  const [connected, setConnected] = useState(false);
  const myStreamRef = useRef(null);
  const peerRef = useRef(null);
  const audioRefsRef = useRef({});
  const peersMapRef = useRef({}); // peerId -> { user, stream }
  const initedRef = useRef(false);

  // ─── Initialize PeerJS ────────────────────────────────────────────────
  useEffect(() => {
    if (!user || !roomId || initedRef.current) return;
    initedRef.current = true;

    const peerId = `wp-${roomId}-${user.id}-${Date.now().toString(36)}`;

    const peer = new Peer(peerId, {
      host: '0.peerjs.com',
      port: 443,
      secure: true,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun2.l.google.com:19302' },
        ],
      },
      debug: 0,
    });

    peer.on('open', (id) => {
      console.log('[Voice] Peer connected:', id);
      setConnected(true);
      getSocket().emit('peer-id', { roomId, peerId: id, user });
    });

    peer.on('call', (call) => {
      console.log('[Voice] Incoming call from:', call.peer);
      if (myStreamRef.current) {
        call.answer(myStreamRef.current);
        call.on('stream', (remoteStream) => {
          console.log('[Voice] Got remote stream from:', call.peer);
          addPeerStream(call.peer, remoteStream);
        });
        call.on('close', () => {
          removePeer(call.peer);
        });
        call.on('error', (err) => {
          console.warn('[Voice] Call error:', err);
          removePeer(call.peer);
        });
      } else {
        // No mic yet, reject
        call.close();
      }
    });

    peer.on('error', (err) => {
      console.warn('[Voice] Peer error:', err.type, err.message);
      if (err.type === 'unavailable-id') {
        // ID taken, retry with new suffix
        initedRef.current = false;
      }
    });

    peer.on('disconnected', () => {
      setConnected(false);
      // Try to reconnect
      setTimeout(() => {
        if (peer.destroyed) return;
        try { peer.reconnect(); } catch {}
      }, 2000);
    });

    peerRef.current = peer;

    return () => {
      initedRef.current = false;
      if (peerRef.current) {
        try { peerRef.current.destroy(); } catch {}
        peerRef.current = null;
      }
      if (myStreamRef.current) {
        myStreamRef.current.getTracks().forEach(t => t.stop());
        myStreamRef.current = null;
      }
      peersMapRef.current = {};
      setPeers([]);
      setConnected(false);
    };
  }, [roomId, user?.id]);

  // ─── Listen for new peers joining ──────────────────────────────────────
  useEffect(() => {
    if (!roomId) return;
    const s = getSocket();

    const handlePeerConnected = ({ peerId, user: peerUser }) => {
      console.log('[Voice] Peer joined:', peerUser?.username, peerId);
      // If we have mic, call the new peer
      if (myStreamRef.current && peerRef.current) {
        setTimeout(() => {
          if (!peerRef.current || !myStreamRef.current) return;
          try {
            const call = peerRef.current.call(peerId, myStreamRef.current);
            if (call) {
              call.on('stream', (remoteStream) => {
                console.log('[Voice] Got stream from new peer:', peerId);
                addPeerStream(peerId, remoteStream, peerUser);
              });
              call.on('close', () => removePeer(peerId));
              call.on('error', (err) => {
                console.warn('[Voice] Error calling peer:', err);
                removePeer(peerId);
              });
            }
          } catch (err) {
            console.warn('[Voice] Failed to call peer:', err);
          }
        }, 500);
      }
    };

    const handlePeerDisconnected = ({ user: peerUser }) => {
      console.log('[Voice] Peer left:', peerUser?.username);
      // Find and remove by user id
      const peerIdToRemove = Object.keys(peersMapRef.current).find(
        pid => peersMapRef.current[pid]?.user?.id === peerUser?.id
      );
      if (peerIdToRemove) removePeer(peerIdToRemove);
    };

    s.on('peer-connected', handlePeerConnected);
    s.on('peer-disconnected', handlePeerDisconnected);

    return () => {
      s.off('peer-connected', handlePeerConnected);
      s.off('peer-disconnected', handlePeerDisconnected);
    };
  }, [roomId, getSocket]);

  // ─── Helper functions ──────────────────────────────────────────────────
  const addPeerStream = useCallback((peerId, stream, peerUser) => {
    peersMapRef.current[peerId] = {
      user: peerUser || peersMapRef.current[peerId]?.user,
      stream,
    };
    setPeers(Object.entries(peersMapRef.current).map(([pid, data]) => ({
      peerId: pid,
      user: data.user,
      stream: data.stream,
    })));
  }, []);

  const removePeer = useCallback((peerId) => {
    delete peersMapRef.current[peerId];
    setPeers(Object.entries(peersMapRef.current).map(([pid, data]) => ({
      peerId: pid,
      user: data.user,
      stream: data.stream,
    })));
  }, []);

  // ─── Render remote audio ───────────────────────────────────────────────
  useEffect(() => {
    peers.forEach(p => {
      const el = audioRefsRef.current[p.peerId];
      if (el && p.stream) {
        if (el.srcObject !== p.stream) {
          el.srcObject = p.stream;
          el.play().catch(() => {});
        }
      }
    });
  }, [peers]);

  // ─── Toggle microphone ─────────────────────────────────────────────────
  const toggleMic = async () => {
    if (muted) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        myStreamRef.current = stream;
        setMuted(false);

        // Re-announce our peer ID so others can call us
        if (peerRef.current) {
          getSocket().emit('peer-id', {
            roomId,
            peerId: peerRef.current.id,
            user,
          });
        }

        // Call all existing peers
        if (peerRef.current) {
          peers.forEach(p => {
            try {
              const call = peerRef.current.call(p.peerId, stream);
              if (call) {
                call.on('stream', (remoteStream) => {
                  addPeerStream(p.peerId, remoteStream, p.user);
                });
                call.on('close', () => removePeer(p.peerId));
              }
            } catch (err) {
              console.warn('[Voice] Failed to call existing peer:', err);
            }
          });
        }
      } catch (err) {
        console.warn('[Voice] Mic access denied:', err);
        alert('Could not access microphone. Please allow mic permissions.');
      }
    } else {
      // Mute
      if (myStreamRef.current) {
        myStreamRef.current.getTracks().forEach(t => t.stop());
        myStreamRef.current = null;
      }
      setMuted(true);
    }
  };

  return (
    <>
      {/* Hidden audio elements for remote peers */}
      {peers.map(p => (
        <audio
          key={p.peerId}
          ref={el => { if (el) audioRefsRef.current[p.peerId] = el; }}
          autoPlay
          playsInline
          style={{ display: 'none' }}
        />
      ))}

      {/* Mic toggle button */}
      <button
        onClick={toggleMic}
        className={`px-3 py-2 rounded-lg text-sm flex items-center gap-1.5 transition-all duration-200 ${
          !muted
            ? 'bg-success/20 text-success border border-success/30'
            : 'bg-dark-border text-gray-400 hover:bg-dark-border/80'
        }`}
        title={muted ? 'Turn on mic' : 'Turn off mic'}
      >
        {!muted ? '🎤' : '🔇'}
        <span className="hidden sm:inline">
          {!muted ? `Live (${peers.length + 1})` : 'Mic'}
        </span>
      </button>
    </>
  );
}
