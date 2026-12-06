import jwt from 'jsonwebtoken';
import { JWT_SECRET } from './config.js';
import { queryOne } from './db.js';

export function signAuthToken(user) {
  return jwt.sign({ sub: user.id, nickname: user.nickname }, JWT_SECRET, { expiresIn: '14d' });
}

export function verifyAuthToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

export function sanitizeUser(row) {
  if (!row) return null;
  let settings = { sound: true, animations: true, compactMode: false };
  try {
    settings = { ...settings, ...JSON.parse(row.settings_json || '{}') };
  } catch {
    // ignore invalid json
  }
  return {
    id: row.id,
    nickname: row.nickname,
    avatarId: row.avatar_id,
    avatarUrl: row.avatar_url,
    bio: row.bio || '',
    totalPoints: Number(row.total_points || 0),
    gamesPlayed: Number(row.games_played || 0),
    wins: Number(row.wins || 0),
    floorsCompleted: Number(row.floors_completed || 0),
    settings,
    createdAt: row.created_at,
  };
}

export function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : null;
}

export async function requireAuth(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) return res.status(401).json({ error: 'Authentication required.' });
    const payload = verifyAuthToken(token);
    if (!payload?.sub) return res.status(401).json({ error: 'Invalid or expired session token.' });

    const user = await queryOne('SELECT * FROM users WHERE id = ?', [payload.sub]);
    if (!user) return res.status(401).json({ error: 'Account no longer exists.' });

    req.user = sanitizeUser(user);
    req.userRow = user;
    next();
  } catch (err) {
    next(err);
  }
}
