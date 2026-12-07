import express from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { queryAll, queryOne, run, withTransaction } from '../db.js';
import { extractBearerToken, sanitizeUser, signAuthToken, verifyAuthToken } from '../auth.js';

const router = express.Router();

async function resolveAuthUser(req) {
  const token = extractBearerToken(req) || (typeof req.query?.token === 'string' ? req.query.token.trim() : '');
  if (!token) return null;
  const payload = verifyAuthToken(token);
  if (!payload?.sub) return null;
  return queryOne('SELECT * FROM users WHERE id = ?', [payload.sub]);
}

function extractUploadIds(userRow, quizzes) {
  const ids = new Set();
  const collect = (url) => {
    if (typeof url === 'string' && url.startsWith('/uploads/')) {
      ids.add(url.slice('/uploads/'.length));
    }
  };
  collect(userRow?.avatar_url);
  for (const q of quizzes) {
    let qs = [];
    try { qs = JSON.parse(q.questions_json || '[]'); } catch { qs = []; }
    for (const item of qs) collect(item?.imageUrl);
  }
  return [...ids];
}

router.get('/export', async (req, res, next) => {
  try {
    const userRow = await resolveAuthUser(req);
    if (!userRow) return res.status(401).json({ error: 'Authentication required.' });

    const [quizzes, dungeons, floorProgress] = await Promise.all([
      queryAll('SELECT * FROM quizzes WHERE owner_id = ?', [userRow.id]),
      queryAll('SELECT * FROM dungeons WHERE owner_id = ?', [userRow.id]),
      queryAll('SELECT * FROM user_floor_progress WHERE user_id = ?', [userRow.id]),
    ]);

    const uploadIds = extractUploadIds(userRow, quizzes);
    const uploadedFiles = [];
    for (const fid of uploadIds) {
      const f = await queryOne('SELECT * FROM uploaded_files WHERE id = ?', [fid]);
      if (f) uploadedFiles.push(f);
    }

    const payload = {
      format: 'azons-backup-v1',
      exportedAt: new Date().toISOString(),
      user: {
        id: userRow.id,
        nickname: userRow.nickname,
        password_hash: userRow.password_hash,
        avatar_id: userRow.avatar_id,
        avatar_url: userRow.avatar_url,
        bio: userRow.bio,
        total_points: userRow.total_points,
        games_played: userRow.games_played,
        wins: userRow.wins,
        floors_completed: userRow.floors_completed,
        settings_json: userRow.settings_json,
        created_at: userRow.created_at,
      },
      quizzes,
      dungeons,
      floorProgress,
      uploadedFiles,
    };

    if (req.query?.download === '1') {
      const safeName = String(userRow.nickname || 'azons').replace(/[^a-zA-Z0-9_-]/g, '_');
      res.setHeader('Content-Disposition', `attachment; filename="azons-backup-${safeName}.json"`);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(JSON.stringify(payload, null, 2));
    }

    res.json(payload);
  } catch (err) {
    next(err);
  }
});

router.post('/import', async (req, res, next) => {
  try {
    let rawBackup = req.body?.backup ?? req.body;
    if (typeof rawBackup === 'string') {
      try { rawBackup = JSON.parse(rawBackup); } catch { rawBackup = null; }
    }
    const backup = rawBackup;
    const isValidOldOrNew =
      backup &&
      (backup.format === 'azons-backup-v1' || (!backup.format && backup.user && (backup.quizzes || backup.dungeons))) &&
      backup.user?.nickname &&
      backup.user?.password_hash;

    if (!isValidOldOrNew) {
      return res.status(400).json({ error: 'Invalid AZONS backup file.' });
    }

    // Check optional logged-in user
    let authUser = null;
    const token = extractBearerToken(req);
    if (token) {
      const payload = verifyAuthToken(token);
      if (payload?.sub) authUser = await queryOne('SELECT * FROM users WHERE id = ?', [payload.sub]);
    }

    const existingByNick = await queryOne(
      'SELECT * FROM users WHERE LOWER(nickname) = LOWER(?)',
      [String(backup.user.nickname).trim()]
    );

    // Prevent overwriting an existing different user without authentication/password
    if (existingByNick && (!authUser || authUser.id !== existingByNick.id)) {
      const pw = String(req.body?.password || '');
      const ok = pw && (await bcrypt.compare(pw, existingByNick.password_hash));
      if (!ok) {
        return res.status(409).json({
          error: 'An account with this nickname already exists on this server. Log in first or provide its password to restore.',
        });
      }
      authUser = existingByNick;
    }

    let targetUserId = authUser?.id || backup.user.id || crypto.randomUUID();
    const now = new Date().toISOString();

    await withTransaction(async () => {
      for (const f of Array.isArray(backup.uploadedFiles) ? backup.uploadedFiles : []) {
        if (!f?.id || !f?.mime || !f?.data_base64) continue;
        const exists = await queryOne('SELECT id FROM uploaded_files WHERE id = ?', [f.id]);
        if (!exists) {
          await run(
            'INSERT INTO uploaded_files (id, mime, data_base64, created_at) VALUES (?, ?, ?, ?)',
            [f.id, f.mime, f.data_base64, f.created_at || now]
          );
        }
      }

      if (!authUser) {
        // Ensure unique user ID if a different user somehow occupies backup.user.id
        const idClash = await queryOne('SELECT id FROM users WHERE id = ?', [targetUserId]);
        if (idClash) targetUserId = crypto.randomUUID();

        await run(
          `INSERT INTO users (id, nickname, password_hash, avatar_id, avatar_url, bio, total_points, games_played, wins, floors_completed, settings_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            targetUserId,
            String(backup.user.nickname).trim().slice(0, 24),
            backup.user.password_hash,
            backup.user.avatar_id || 'warrior-kael',
            backup.user.avatar_url || '/avatars/warrior-kael.jpg',
            backup.user.bio || '',
            Number(backup.user.total_points || 0),
            Number(backup.user.games_played || 0),
            Number(backup.user.wins || 0),
            Number(backup.user.floors_completed || 0),
            backup.user.settings_json || '{"sound":true,"animations":true,"compactMode":false}',
            backup.user.created_at || now,
          ]
        );
      } else {
        await run(
          `UPDATE users SET avatar_id = ?, avatar_url = ?, bio = ?, settings_json = ? WHERE id = ?`,
          [
            backup.user.avatar_id || authUser.avatar_id,
            backup.user.avatar_url || authUser.avatar_url,
            backup.user.bio ?? authUser.bio,
            backup.user.settings_json || authUser.settings_json,
            targetUserId,
          ]
        );
      }

      for (const q of Array.isArray(backup.quizzes) ? backup.quizzes : []) {
        if (!q?.id || !q?.title) continue;
        const existingQ = await queryOne('SELECT id, owner_id FROM quizzes WHERE id = ?', [q.id]);
        if (!existingQ) {
          await run(
            `INSERT INTO quizzes (id, owner_id, title, description, theme, questions_json, is_private, version, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
            [q.id, targetUserId, q.title, q.description || '', q.theme || 'obsidian', q.questions_json || '[]', Number(q.version || 1), q.created_at || now, q.updated_at || now]
          );
        } else if (existingQ.owner_id === targetUserId) {
          await run(
            `UPDATE quizzes SET title = ?, description = ?, theme = ?, questions_json = ?, updated_at = ? WHERE id = ?`,
            [q.title, q.description || '', q.theme || 'obsidian', q.questions_json || '[]', now, q.id]
          );
        }
      }

      for (const d of Array.isArray(backup.dungeons) ? backup.dungeons : []) {
        if (!d?.id || !d?.name) continue;
        const existingD = await queryOne('SELECT id, owner_id FROM dungeons WHERE id = ?', [d.id]);
        if (!existingD) {
          await run(
            `INSERT INTO dungeons (id, owner_id, name, description, theme, nodes_json, edges_json, viewport_json, is_private, version, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
            [d.id, targetUserId, d.name, d.description || '', d.theme || 'obsidian-spire', d.nodes_json || '[]', d.edges_json || '[]', d.viewport_json || '{"x":0,"y":0,"zoom":1}', Number(d.version || 1), d.created_at || now, d.updated_at || now]
          );
        } else if (existingD.owner_id === targetUserId) {
          await run(
            `UPDATE dungeons SET name = ?, description = ?, theme = ?, nodes_json = ?, edges_json = ?, viewport_json = ?, updated_at = ? WHERE id = ?`,
            [d.name, d.description || '', d.theme || 'obsidian-spire', d.nodes_json || '[]', d.edges_json || '[]', d.viewport_json || '{"x":0,"y":0,"zoom":1}', now, d.id]
          );
        }
      }

      for (const fp of Array.isArray(backup.floorProgress) ? backup.floorProgress : []) {
        if (!fp?.dungeon_id || !fp?.node_id) continue;
        const existsFp = await queryOne(
          'SELECT id FROM user_floor_progress WHERE user_id = ? AND dungeon_id = ? AND node_id = ?',
          [targetUserId, fp.dungeon_id, fp.node_id]
        );
        if (!existsFp) {
          await run(
            `INSERT INTO user_floor_progress (id, user_id, dungeon_id, node_id, status, best_score, best_accuracy, completed_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [crypto.randomUUID(), targetUserId, fp.dungeon_id, fp.node_id, fp.status || 'completed', Number(fp.best_score || 0), Number(fp.best_accuracy || 0), fp.completed_at || now]
          );
        }
      }
    });

    const userRow = await queryOne('SELECT * FROM users WHERE id = ?', [targetUserId]);
    res.json({
      ok: true,
      token: signAuthToken(userRow),
      user: sanitizeUser(userRow),
      restoredQuizzes: (backup.quizzes || []).length,
      restoredDungeons: (backup.dungeons || []).length,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
