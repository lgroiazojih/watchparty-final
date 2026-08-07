const express = require('express');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('./db');
const { generateToken, authMiddleware, optionalAuth } = require('./auth');

const router = express.Router();

// ─── Multer for avatar uploads ──────────────────────────────────────────────
const AVATAR_DIR = path.join(__dirname, '..', 'data', 'avatars');
if (!fs.existsSync(AVATAR_DIR)) fs.mkdirSync(AVATAR_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, AVATAR_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `${req.user.id}-${Date.now()}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|gif|webp/;
    const ok = allowed.test(path.extname(file.originalname).toLowerCase()) && allowed.test(file.mimetype.split('/')[1] || '');
    cb(null, !!ok);
  }
});

const EMOJI_AVATARS = ['😀','😎','🦊','🐱','🐶','🦁','🐸','🐙','🦄','Batman','🤖','🎃','👻','💀','Wizard',' Alien',' 🤠',' 👽',' 🎭',' 🦸',' 🧛',' 🧟',' 🤡',' 👾',' 🎮',' 🎵',' 🔥',' ⚡',' 🌟',' 💎',' 🎯'];

// ─── Auth Routes ────────────────────────────────────────────────────────────
router.post('/register', (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
    if (username.length < 3) return res.status(400).json({ error: 'Username must be at least 3 characters' });
    if (password.length < 4) return res.status(400).json({ error: 'Password must be at least 4 characters' });

    const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (exists) return res.status(400).json({ error: 'Username already taken' });

    const hash = bcrypt.hashSync(password, 10);
    const avatar = EMOJI_AVATARS[Math.floor(Math.random() * EMOJI_AVATARS.length)];
    const result = db.prepare('INSERT INTO users (username, password, display_name, avatar) VALUES (?, ?, ?, ?)').run(username, hash, username, avatar);

    const user = { id: result.lastInsertRowid, username, avatar };
    const token = generateToken(user);
    res.cookie('token', token, { httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000, sameSite: 'lax' });
    res.json({ user: { id: user.id, username, display_name: username, avatar } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/login', (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Username and password required' });

    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user || !bcrypt.compareSync(password, user.password)) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const token = generateToken(user);
    res.cookie('token', token, { httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000, sameSite: 'lax' });
    res.json({ user: { id: user.id, username: user.username, display_name: user.display_name, avatar: user.avatar, avatar_path: user.avatar_path } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true });
});

router.get('/me', authMiddleware, (req, res) => {
  try {
    const user = db.prepare('SELECT id, username, display_name, avatar, avatar_path FROM users WHERE id = ?').get(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Profile Routes ─────────────────────────────────────────────────────────
router.put('/profile', authMiddleware, (req, res) => {
  try {
    const { display_name, avatar } = req.body;
    const updates = [];
    const params = [];
    if (display_name) { updates.push('display_name = ?'); params.push(display_name); }
    if (avatar) { updates.push('avatar = ?'); params.push(avatar); }
    if (updates.length === 0) return res.status(400).json({ error: 'Nothing to update' });
    params.push(req.user.id);
    db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    const user = db.prepare('SELECT id, username, display_name, avatar, avatar_path FROM users WHERE id = ?').get(req.user.id);
    res.json({ user });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/profile/upload', authMiddleware, upload.single('avatar'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const filename = req.file.filename;
    // Delete old avatar file if exists
    const old = db.prepare('SELECT avatar_path FROM users WHERE id = ?').get(req.user.id);
    if (old?.avatar_path) {
      const oldPath = path.join(AVATAR_DIR, old.avatar_path);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
    db.prepare('UPDATE users SET avatar_path = ?, avatar = NULL WHERE id = ?').run(filename, req.user.id);
    const user = db.prepare('SELECT id, username, display_name, avatar, avatar_path FROM users WHERE id = ?').get(req.user.id);
    res.json({ user });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/avatars/:filename', (req, res) => {
  const filePath = path.join(AVATAR_DIR, req.params.filename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
  res.sendFile(filePath);
});

// ─── Room Routes ────────────────────────────────────────────────────────────
router.post('/rooms', authMiddleware, (req, res) => {
  try {
    const { name, video_url, is_private, password } = req.body;
    if (!name) return res.status(400).json({ error: 'Room name required' });
    const id = uuidv4().slice(0, 8);
    const hashedPw = password ? bcrypt.hashSync(password, 10) : null;
    db.prepare('INSERT INTO rooms (id, name, video_url, creator_id, creator_name, is_private, password) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, name, video_url || '', req.user.id, req.user.username, is_private ? 1 : 0, hashedPw);
    res.json({ room: { id, name, video_url, creator_id: req.user.id, creator_name: req.user.username, is_private: !!is_private } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/rooms', optionalAuth, (req, res) => {
  try {
    const rooms = db.prepare('SELECT id, name, video_url, creator_id, creator_name, is_private, created_at FROM rooms ORDER BY created_at DESC').all();
    // Hide private room details from non-creators
    const result = rooms.map(r => ({
      ...r,
      is_private: !!r.is_private,
      video_url: r.is_private && (!req.user || req.user.id !== r.creator_id) ? null : r.video_url
    }));
    res.json({ rooms: result });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/rooms/:id', optionalAuth, (req, res) => {
  try {
    const room = db.prepare('SELECT id, name, video_url, creator_id, creator_name, is_private, created_at FROM rooms WHERE id = ?').get(req.params.id);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    // Check if private and user is not authenticated or not creator
    if (room.is_private && (!req.user || req.user.id !== room.creator_id)) {
      // Check if user has password-verified (tracked via session/cookie in frontend)
      return res.json({ room: { ...room, is_private: true, video_url: null, requires_password: true } });
    }
    res.json({ room: { ...room, is_private: !!room.is_private, requires_password: false } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/rooms/:id/verify', (req, res) => {
  try {
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(req.params.id);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    if (!room.is_private) return res.json({ ok: true, room: { id: room.id, name: room.name, video_url: room.video_url, creator_id: room.creator_id, creator_name: room.creator_name, is_private: true } });
    const { password } = req.body;
    if (!password) return res.status(400).json({ error: 'Password required' });
    if (!bcrypt.compareSync(password, room.password)) return res.status(401).json({ error: 'Incorrect password' });
    res.json({ ok: true, room: { id: room.id, name: room.name, video_url: room.video_url, creator_id: room.creator_id, creator_name: room.creator_name, is_private: true } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/rooms/:id/controls', optionalAuth, (req, res) => {
  try {
    const controls = db.prepare(`
      SELECT rc.user_id, u.username, u.display_name, u.avatar, u.avatar_path
      FROM room_controls rc JOIN users u ON rc.user_id = u.id
      WHERE rc.room_id = ?
    `).all(req.params.id);
    res.json({ controls });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/rooms/:id/grant-control', authMiddleware, (req, res) => {
  try {
    const room = db.prepare('SELECT creator_id FROM rooms WHERE id = ?').get(req.params.id);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    if (room.creator_id !== req.user.id) return res.status(403).json({ error: 'Only creator can grant control' });
    const { userId } = req.body;
    db.prepare('INSERT OR IGNORE INTO room_controls (room_id, user_id) VALUES (?, ?)').run(req.params.id, userId);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/rooms/:id/revoke-control', authMiddleware, (req, res) => {
  try {
    const room = db.prepare('SELECT creator_id FROM rooms WHERE id = ?').get(req.params.id);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    if (room.creator_id !== req.user.id) return res.status(403).json({ error: 'Only creator can revoke control' });
    const { userId } = req.body;
    db.prepare('DELETE FROM room_controls WHERE room_id = ? AND user_id = ?').run(req.params.id, userId);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Users ──────────────────────────────────────────────────────────────────
router.get('/users', authMiddleware, (req, res) => {
  try {
    const users = db.prepare('SELECT id, username, display_name, avatar, avatar_path FROM users').all();
    res.json({ users });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Health ─────────────────────────────────────────────────────────────────
router.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

module.exports = router;
