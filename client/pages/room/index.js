import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/router';
import { io } from 'socket.io-client';
import { useAuth } from '../_app';
import Layout from '../../components/Layout';
import VideoPlayer from '../../components/VideoPlayer';
import Chat from '../../components/Chat';
import Reactions from '../../components/Reactions';
import VoiceChat from '../../components/VoiceChat';

let socket = null;

function getSocket() {
  if (!socket || socket.disconnected) {
    socket = io(typeof window !== 'undefined' ? window.location.origin : '', {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 10,
    });
  }
  return socket;
}

export default function RoomPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { id: roomId } = router.query;

  const [room, setRoom] = useState(null);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [controls, setControls] = useState([]);
  const [showControls, setShowControls] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showChat, setShowChat] = useState(false);
  const [pwModal, setPwModal] = useState(false);
  const [pwInput, setPwInput] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwLoading, setPwLoading] = useState(false);
  const socketInitRef = useRef(false);

  const isCreator = user && room && user.id === room.creator_id;
  const hasControl = isCreator || controls.some(c => c.user_id === user?.id);

  // ─── Load room info ────────────────────────────────────────────────────
  useEffect(() => {
    if (!roomId) return;

    setLoading(true);
    setError('');

    fetch(`/api/rooms/${roomId}`, { credentials: 'include' })
      .then(r => r.json())
      .then(data => {
        if (data.error) throw new Error(data.error);
        const r = data.room;

        if (r.requires_password) {
          setRoom(r);
          setPwModal(true);
          setLoading(false);
          return;
        }

        setRoom(r);
        setLoading(false);

        // Fetch controls if logged in
        if (user) {
          fetch(`/api/rooms/${roomId}/controls`, { credentials: 'include' })
            .then(r2 => r2.json())
            .then(d => { if (d?.controls) setControls(d.controls); })
            .catch(() => {});
        }
      })
      .catch(err => {
        setError(err.message || 'Failed to load room');
        setLoading(false);
      });
  }, [roomId, user]);

  // ─── Socket.io room join ───────────────────────────────────────────────
  useEffect(() => {
    if (!roomId || !room || room.requires_password) return;

    const s = getSocket();

    const onConnect = () => {
      s.emit('join-room', { roomId, user: user || { id: 0, username: 'Guest', display_name: 'Guest', avatar: '👤' } });
    };

    if (s.connected) {
      onConnect();
    } else {
      s.once('connect', onConnect);
    }

    s.on('room-users', (users) => setOnlineUsers(users));

    s.on('control-updated', ({ userId, granted }) => {
      setControls(prev => {
        if (granted) {
          if (prev.some(c => c.user_id === userId)) return prev;
          return [...prev, { user_id: userId }];
        } else {
          return prev.filter(c => c.user_id !== userId);
        }
      });
    });

    s.on('connect_error', () => {
      console.warn('[Room] Socket connection error');
    });

    socketInitRef.current = true;

    return () => {
      s.emit('leave-room', roomId);
      s.off('room-users');
      s.off('control-updated');
      s.off('connect');
      s.off('connect_error');
      socketInitRef.current = false;
    };
  }, [roomId, room?.requires_password, user]);

  // ─── Password verify ───────────────────────────────────────────────────
  const handlePasswordSubmit = async () => {
    if (!pwInput.trim()) return;
    setPwLoading(true);
    setPwError('');

    try {
      const res = await fetch(`/api/rooms/${roomId}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ password: pwInput }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'Wrong password');
      setRoom(data.room);
      setPwModal(false);
      setPwError('');

      // Fetch controls
      if (user) {
        fetch(`/api/rooms/${roomId}/controls`, { credentials: 'include' })
          .then(r => r.json())
          .then(d => { if (d?.controls) setControls(d.controls); })
          .catch(() => {});
      }
    } catch (err) {
      setPwError(err.message);
    } finally {
      setPwLoading(false);
    }
  };

  // ─── Permission handlers ───────────────────────────────────────────────
  const handleGrantControl = (userId) => {
    getSocket().emit('grant-control', { roomId, userId });
    setControls(prev => {
      if (prev.some(c => c.user_id === userId)) return prev;
      return [...prev, { user_id: userId }];
    });
  };

  const handleRevokeControl = (userId) => {
    getSocket().emit('revoke-control', { roomId, userId });
    setControls(prev => prev.filter(c => c.user_id !== userId));
  };

  // ─── Loading state ─────────────────────────────────────────────────────
  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="text-center">
            <div className="w-10 h-10 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm text-gray-400">Loading room...</p>
          </div>
        </div>
      </Layout>
    );
  }

  // ─── Error state ───────────────────────────────────────────────────────
  if (error) {
    return (
      <Layout>
        <div className="max-w-xl mx-auto px-4 py-20 text-center animate-fade-in">
          <div className="text-5xl mb-4">😔</div>
          <p className="text-danger text-lg mb-2">{error}</p>
          <p className="text-gray-500 text-sm mb-4">The room might not exist or was deleted.</p>
          <button onClick={() => router.push('/')} className="btn-primary">
            Go Home
          </button>
        </div>
      </Layout>
    );
  }

  // ─── Password modal ────────────────────────────────────────────────────
  if (pwModal) {
    return (
      <Layout>
        <div className="max-w-md mx-auto px-4 py-20 animate-fade-in">
          <div className="card text-center">
            <div className="text-4xl mb-4">🔒</div>
            <h2 className="text-lg font-bold mb-2">Private Room</h2>
            <p className="text-gray-400 text-sm mb-4">Enter the password to join this room.</p>
            {pwError && (
              <div className="bg-danger/20 border border-danger/50 text-danger px-4 py-2 rounded-lg text-sm mb-4">
                {pwError}
              </div>
            )}
            <input
              type="password"
              className="input-field mb-4"
              value={pwInput}
              onChange={(e) => setPwInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handlePasswordSubmit()}
              placeholder="Room password"
              autoFocus
            />
            <div className="flex gap-3">
              <button onClick={() => router.push('/')} className="btn-ghost flex-1">
                Cancel
              </button>
              <button
                onClick={handlePasswordSubmit}
                className="btn-primary flex-1"
                disabled={pwLoading}
              >
                {pwLoading ? 'Checking...' : 'Join'}
              </button>
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  // ─── Main room UI ──────────────────────────────────────────────────────
  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3 sm:py-4 animate-fade-in">
        {/* Room Header */}
        <div className="flex items-center justify-between mb-3 sm:mb-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-lg sm:text-xl font-bold truncate">{room?.name}</h1>
            <p className="text-xs sm:text-sm text-gray-400">
              by {room?.creator_name}
              <span className="mx-1">•</span>
              <span className="text-success">{onlineUsers.length} online</span>
            </p>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0 ml-2">
            {isCreator && (
              <button
                onClick={() => setShowControls(!showControls)}
                className="btn-ghost text-xs sm:text-sm px-2 sm:px-3"
              >
                <span className="hidden sm:inline">🎮 Controls</span>
                <span className="sm:hidden">🎮</span>
              </button>
            )}
            {user && (
              <VoiceChat roomId={roomId} user={user} getSocket={getSocket} />
            )}
          </div>
        </div>

        {/* Control Management Panel */}
        {showControls && isCreator && (
          <div className="card mb-3 sm:mb-4 animate-slide-up">
            <h3 className="font-semibold mb-3 text-sm text-gray-400">Grant video control to users:</h3>
            <div className="space-y-2">
              {onlineUsers.filter(u => u.id !== user?.id).length === 0 && (
                <p className="text-xs text-gray-500">No other users online yet.</p>
              )}
              {onlineUsers.filter(u => u.id !== user?.id).map(u => {
                const granted = controls.some(c => c.user_id === u.id);
                return (
                  <div key={u.id} className="flex items-center justify-between py-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-lg flex-shrink-0">{u.avatar || '👤'}</span>
                      <span className="text-sm truncate">{u.display_name || u.username}</span>
                      {granted && <span className="text-xs text-success flex-shrink-0">🎮</span>}
                    </div>
                    <button
                      onClick={() => granted ? handleRevokeControl(u.id) : handleGrantControl(u.id)}
                      className={`text-xs px-3 py-1.5 rounded-lg transition-all flex-shrink-0 ml-2 ${
                        granted
                          ? 'bg-danger/20 text-danger hover:bg-danger/30'
                          : 'bg-success/20 text-success hover:bg-success/30'
                      }`}
                    >
                      {granted ? 'Revoke' : 'Grant'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Main Content */}
        <div className="flex flex-col lg:flex-row gap-3 sm:gap-4">
          {/* Video Section */}
          <div className="flex-1 min-w-0">
            <div className="relative">
              <VideoPlayer
                roomId={roomId}
                videoUrl={room?.video_url}
                hasControl={hasControl}
                getSocket={getSocket}
              />
              <Reactions roomId={roomId} user={user} getSocket={getSocket} />
            </div>

            {/* Online Users Bar */}
            <div className="mt-2 sm:mt-3 flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <span className="text-[10px] sm:text-xs text-gray-500">Online:</span>
              {onlineUsers.map(u => (
                <div
                  key={u.id}
                  className="flex items-center gap-1 bg-dark-card border border-dark-border rounded-full px-1.5 sm:px-2 py-0.5 sm:py-1 text-[10px] sm:text-xs"
                  title={u.display_name || u.username}
                >
                  <span>{u.avatar || '👤'}</span>
                  <span className="text-gray-300 truncate max-w-[80px] sm:max-w-none">
                    {u.display_name || u.username}
                  </span>
                  {(u.id === room?.creator_id || controls.some(c => c.user_id === u.id)) && (
                    <span className="text-success">🎮</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Chat Section */}
          <div className="lg:w-[320px] xl:w-[360px] flex-shrink-0">
            {/* Mobile chat toggle */}
            <button
              onClick={() => setShowChat(!showChat)}
              className="lg:hidden btn-ghost w-full mb-2 text-sm py-2.5"
            >
              {showChat ? '✕ Close Chat' : `💬 Chat${onlineUsers.length > 0 ? ` (${onlineUsers.length})` : ''}`}
            </button>
            <div className={`${showChat ? 'block' : 'hidden'} lg:block`}>
              <Chat roomId={roomId} user={user} getSocket={getSocket} />
            </div>
          </div>
        </div>

        {/* Login prompt for guests */}
        {!user && (
          <div className="mt-4 card border-primary/30 bg-primary/5 text-center">
            <p className="text-sm text-gray-300 mb-2">
              Log in to chat, react, and use voice chat
            </p>
            <div className="flex gap-2 justify-center">
              <a href="/login" className="btn-primary text-sm">Log In</a>
              <a href="/register" className="btn-ghost text-sm">Sign Up</a>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
