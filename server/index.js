const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const path = require('path');
const db = require('./db');
const routes = require('./routes');
const { verifyToken } = require('./auth');

const PORT = process.env.PORT || 3000;
const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
  pingTimeout: 60000,
  pingInterval: 25000
});

// ─── Middleware ──────────────────────────────────────────────────────────────
app.use(cors({ origin: '*', credentials: true }));
app.use(express.json());
app.use(cookieParser());

// ─── API Routes ─────────────────────────────────────────────────────────────
app.use('/api', routes);

// ─── Static Files (Next.js export) ──────────────────────────────────────────
const clientOut = path.join(__dirname, '..', 'client', 'out');
app.use(express.static(clientOut));

// SPA fallback: serve index.html for non-API, non-file routes
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) return;
  res.sendFile(path.join(clientOut, 'index.html'));
});

// ─── Socket.io ──────────────────────────────────────────────────────────────
const roomUsers = {}; // { roomId: [{ socketId, user, peerId }] }

io.on('connection', (socket) => {
  let currentRoom = null;
  let currentUser = null;

  // ─── Join Room ──────────────────────────────────────────────────────────
  socket.on('join-room', ({ roomId, user }) => {
    if (!roomId || !user) return;
    currentRoom = roomId;
    currentUser = user;
    socket.join(roomId);

    if (!roomUsers[roomId]) roomUsers[roomId] = [];
    // Remove existing entry for this socket (reconnect) and same user ID
    roomUsers[roomId] = roomUsers[roomId].filter(
      u => u.socketId !== socket.id && (user.id === 0 || u.user.id !== user.id)
    );
    roomUsers[roomId].push({ socketId: socket.id, user, peerId: null });

    io.to(roomId).emit('room-users', roomUsers[roomId].map(u => u.user));

    // Send chat history
    try {
      const messages = db.prepare('SELECT * FROM messages WHERE room_id = ? ORDER BY created_at DESC LIMIT 50').all(roomId).reverse();
      socket.emit('chat-history', messages);
    } catch (e) {
      socket.emit('chat-history', []);
    }
  });

  // ─── Leave Room ─────────────────────────────────────────────────────────
  socket.on('leave-room', (roomId) => {
    handleLeave(socket, roomId);
  });

  // ─── Video Sync ─────────────────────────────────────────────────────────
  socket.on('video-action', ({ roomId, action, time }) => {
    socket.to(roomId).emit('video-state', { action, time });
  });

  // ─── Chat ───────────────────────────────────────────────────────────────
  socket.on('chat-message', ({ roomId, message }) => {
    try {
      db.prepare('INSERT INTO messages (room_id, user_id, username, content) VALUES (?, ?, ?, ?)').run(roomId, message.user_id, message.username, message.content);
    } catch (e) { /* ignore */ }
    io.to(roomId).emit('chat-message', { ...message, created_at: new Date().toISOString() });
  });

  // ─── Reactions ──────────────────────────────────────────────────────────
  socket.on('reaction', ({ roomId, emoji }) => {
    socket.to(roomId).emit('reaction', { emoji, user: currentUser, id: Date.now() });
  });

  // ─── Control Management ─────────────────────────────────────────────────
  socket.on('grant-control', ({ roomId, userId }) => {
    const room = db.prepare('SELECT creator_id FROM rooms WHERE id = ?').get(roomId);
    if (room && room.creator_id === currentUser?.id) {
      db.prepare('INSERT OR IGNORE INTO room_controls (room_id, user_id) VALUES (?, ?)').run(roomId, userId);
      io.to(roomId).emit('control-updated', { userId, granted: true });
    }
  });

  socket.on('revoke-control', ({ roomId, userId }) => {
    const room = db.prepare('SELECT creator_id FROM rooms WHERE id = ?').get(roomId);
    if (room && room.creator_id === currentUser?.id) {
      db.prepare('DELETE FROM room_controls WHERE room_id = ? AND user_id = ?').run(roomId, userId);
      io.to(roomId).emit('control-updated', { userId, granted: false });
    }
  });

  // ─── Peer (Voice Chat) ──────────────────────────────────────────────────
  socket.on('peer-id', ({ roomId, peerId }) => {
    if (roomUsers[roomId]) {
      const entry = roomUsers[roomId].find(u => u.socketId === socket.id);
      if (entry) entry.peerId = peerId;
    }
    socket.to(roomId).emit('peer-connected', { peerId, user: currentUser });
  });

  socket.on('peer-disconnect', ({ roomId }) => {
    socket.to(roomId).emit('peer-disconnected', { user: currentUser });
  });

  // ─── Disconnect ─────────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    if (currentRoom) handleLeave(socket, currentRoom);
  });

  function handleLeave(sock, roomId) {
    sock.leave(roomId);
    if (roomUsers[roomId]) {
      roomUsers[roomId] = roomUsers[roomId].filter(u => u.socketId !== sock.id);
      io.to(roomId).emit('room-users', roomUsers[roomId].map(u => u.user));
      if (roomUsers[roomId].length === 0) delete roomUsers[roomId];
    }
    sock.to(roomId).emit('peer-disconnected', { user: currentUser });
    currentRoom = null;
    currentUser = null;
  }
});

// ─── Start ──────────────────────────────────────────────────────────────────
server.listen(PORT, () => {
  console.log(`WatchParty server running on port ${PORT}`);
});
