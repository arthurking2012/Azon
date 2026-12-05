import express from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { queryOne, run } from '../db.js';
import { requireAuth, sanitizeUser, signAuthToken } from '../auth.js';
import { ANIME_AVATARS, findAvatarById } from '../avatars.js';

const router = express.Router();

function validateNickname(raw) {
  const nickname = String(raw || '').trim();
  if (nickname.length < 2 || nickname.length > 24) {
    return { error: 'Nickname must be between 2 and 24 characters.' };
  }
  if (!/^[a-zA-Z0-9 _.-]+$/.test(nickname)) {
    return { error: 'Nickname may only use letters, numbers, spaces, underscores, dots, and hyphens.' };
  }
  return { nickname };
}

router.post('/register', async (req, res) => {
  try {
    const { error, nickname } = validateNickname(req.body?.nickname);
    if (error) return res.status(400).json({ error });

    const password = String(req.body?.password || '');
    if (password.length < 4 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be between 4 and 128 characters.' });
    }

    const existing = queryOne('SELECT id FROM users WHERE nickname = ?', [nickname]);
    if (existing) {
      return res.status(409).json({ error: 'That nickname is already claimed.' });
    }

    const avatar = findAvatarById(req.body?.avatarId);
    const id = crypto.randomUUID();
    const passwordHash = await bcrypt.hash(password, 10);
    const now = new Date().toISOString();

    run(
      `INSERT INTO users (id, nickname, password_hash, avatar_id, avatar_url, bio, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, nickname, passwordHash, avatar.id, avatar.url, '', now]
    );

    const userRow = queryOne('SELECT * FROM users WHERE id = ?', [id]);
    const user = sanitizeUser(userRow);
    const token = signAuthToken(userRow);
    res.status(201).json({ token, user });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Failed to create account.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const nickname = String(req.body?.nickname || '').trim();
    const password = String(req.body?.password || '');
    if (!nickname || !password) {
      return res.status(400).json({ error: 'Nickname and password are required.' });
    }

    const userRow = queryOne('SELECT * FROM users WHERE nickname = ?', [nickname]);
    if (!userRow) {
      return res.status(401).json({ error: 'Invalid nickname or password.' });
    }

    const valid = await bcrypt.compare(password, userRow.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid nickname or password.' });
    }

    const user = sanitizeUser(userRow);
    const token = signAuthToken(userRow);
    res.json({ token, user });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Failed to sign in.' });
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user, avatars: ANIME_AVATARS });
});

router.put('/profile', requireAuth, (req, res) => {
  try {
    const updates = {};
    if (req.body?.nickname !== undefined) {
      const { error, nickname } = validateNickname(req.body.nickname);
      if (error) return res.status(400).json({ error });
      const conflict = queryOne('SELECT id FROM users WHERE nickname = ? AND id != ?', [
        nickname,
        req.user.id,
      ]);
      if (conflict) {
        return res.status(409).json({ error: 'That nickname is already taken.' });
      }
      updates.nickname = nickname;
    }

    if (req.body?.avatarId !== undefined) {
      if (req.body.avatarId === 'custom' && typeof req.body.avatarUrl === 'string' && req.body.avatarUrl.startsWith('/uploads/')) {
        updates.avatar_id = 'custom';
        updates.avatar_url = req.body.avatarUrl;
      } else {
        const avatar = findAvatarById(req.body.avatarId);
        updates.avatar_id = avatar.id;
        updates.avatar_url = avatar.url;
      }
    }

    if (req.body?.bio !== undefined) {
      updates.bio = String(req.body.bio || '').slice(0, 280);
    }

    if (req.body?.settings !== undefined && typeof req.body.settings === 'object') {
      const merged = { ...req.user.settings, ...req.body.settings };
      updates.settings_json = JSON.stringify({
        sound: Boolean(merged.sound),
        animations: Boolean(merged.animations),
        compactMode: Boolean(merged.compactMode),
      });
    }

    const keys = Object.keys(updates);
    if (keys.length > 0) {
      const setClause = keys.map((k) => `${k} = ?`).join(', ');
      run(`UPDATE users SET ${setClause} WHERE id = ?`, [...keys.map((k) => updates[k]), req.user.id]);
    }

    const updated = sanitizeUser(queryOne('SELECT * FROM users WHERE id = ?', [req.user.id]));
    res.json({ user: updated });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

router.put('/password', requireAuth, async (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 4 || newPassword.length > 128) {
      return res.status(400).json({ error: 'New password must be 4-128 characters.' });
    }
    const valid = await bcrypt.compare(currentPassword, req.userRow.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    const hash = await bcrypt.hash(newPassword, 10);
    run('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.user.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Password change error:', err);
    res.status(500).json({ error: 'Failed to update password.' });
  }
});

export default router;
