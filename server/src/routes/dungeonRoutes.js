import express from 'express';
import crypto from 'crypto';
import { queryAll, queryOne, run } from '../db.js';
import { requireAuth } from '../auth.js';
import {
  canEditProject,
  canManageProject,
  canReadProject,
  getProjectRole,
  listCollaboratorsForProject,
} from '../permissions.js';
import { getDungeonProgressSummary } from '../utils/dungeonProgress.js';

const router = express.Router();
router.use(requireAuth);

function sanitizeNodes(rawNodes) {
  if (!Array.isArray(rawNodes)) return [];
  return rawNodes.slice(0, 100).map((n, idx) => ({
    id: String(n?.id || crypto.randomUUID()),
    label: String(n?.label || `Floor ${idx + 1}`).slice(0, 60),
    x: Number.isFinite(Number(n?.x)) ? Number(n.x) : 200 + idx * 140,
    y: Number.isFinite(Number(n?.y)) ? Number(n.y) : 240,
    radius: Math.max(30, Math.min(110, Number(n?.radius || 46))),
    order: Number.isFinite(Number(n?.order)) ? Number(n.order) : idx + 1,
    quizId: n?.quizId ? String(n.quizId) : '',
    rewardPoints: Math.max(0, Math.min(50000, Number(n?.rewardPoints ?? 500))),
    timeLimitOverride: n?.timeLimitOverride ? Math.max(5, Math.min(180, Number(n.timeLimitOverride))) : 0,
    passPercentage: Math.max(0, Math.min(100, Number(n?.passPercentage ?? 0))),
  }));
}

function sanitizeEdges(rawEdges, validNodeIds) {
  if (!Array.isArray(rawEdges)) return [];
  const seen = new Set();
  const out = [];
  for (const e of rawEdges.slice(0, 300)) {
    const fromId = String(e?.fromId || '');
    const toId = String(e?.toId || '');
    if (!fromId || !toId || fromId === toId || !validNodeIds.has(fromId) || !validNodeIds.has(toId)) continue;
    const key = `${fromId}->${toId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: String(e?.id || crypto.randomUUID()), fromId, toId });
  }
  return out;
}

async function formatDungeon(row, userId, role = 'owner') {
  let nodes = [];
  let edges = [];
  let viewport = { x: 0, y: 0, zoom: 1 };
  try { nodes = JSON.parse(row.nodes_json || '[]'); } catch { nodes = []; }
  try { edges = JSON.parse(row.edges_json || '[]'); } catch { edges = []; }
  try { viewport = { ...viewport, ...JSON.parse(row.viewport_json || '{}') }; } catch { /* ignore */ }

  const [owner, progress] = await Promise.all([
    queryOne('SELECT id, nickname, avatar_url FROM users WHERE id = ?', [row.owner_id]),
    getDungeonProgressSummary(userId, row),
  ]);

  const quizIds = [...new Set(nodes.map((n) => n.quizId).filter(Boolean))];
  const quizMetaMap = new Map();
  for (const qId of quizIds) {
    const qRow = await queryOne('SELECT id, title, questions_json FROM quizzes WHERE id = ?', [qId]);
    if (qRow) {
      let qCount = 0;
      try { qCount = JSON.parse(qRow.questions_json || '[]').length; } catch { qCount = 0; }
      quizMetaMap.set(qId, { title: qRow.title, questionCount: qCount });
    }
  }

  const enrichedNodes = nodes.map((n) => ({
    ...n,
    quizTitle: quizMetaMap.get(n.quizId)?.title || '',
    quizQuestionCount: quizMetaMap.get(n.quizId)?.questionCount || 0,
    progress: progress.nodeStatuses[n.id] || { status: 'unlocked', isCompleted: false, isUnlocked: true, bestScore: 0, bestAccuracy: 0 },
  }));

  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerNickname: owner?.nickname || 'Unknown',
    ownerAvatarUrl: owner?.avatar_url || '/avatars/warrior-kael.jpg',
    name: row.name,
    description: row.description || '',
    theme: row.theme || 'obsidian-spire',
    nodes: enrichedNodes,
    edges,
    viewport,
    totalFloors: progress.totalFloors,
    completedFloors: progress.completedFloors,
    completionPct: progress.completionPct,
    isPrivate: Boolean(row.is_private),
    version: Number(row.version || 1),
    role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

router.get('/', async (req, res, next) => {
  try {
    const search = String(req.query.q || '').trim().toLowerCase();
    const ownedRows = await queryAll('SELECT * FROM dungeons WHERE owner_id = ? ORDER BY updated_at DESC', [req.user.id]);
    const sharedRows = await queryAll(
      `SELECT d.*, c.role AS collab_role
       FROM collaborators c
       JOIN dungeons d ON d.id = c.project_id
       WHERE c.project_type = 'dungeon' AND c.user_id = ?
       ORDER BY d.updated_at DESC`,
      [req.user.id]
    );

    const owned = await Promise.all(ownedRows.map((r) => formatDungeon(r, req.user.id, 'owner')));
    const shared = await Promise.all(sharedRows.map((r) => formatDungeon(r, req.user.id, r.collab_role)));
    const combined = [...owned, ...shared].filter((d) =>
      !search || d.name.toLowerCase().includes(search) || d.description.toLowerCase().includes(search)
    );
    res.json({ dungeons: combined });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const { exists, role, project } = await getProjectRole('dungeon', req.params.id, req.user.id);
    if (!exists) return res.status(404).json({ error: 'Dungeon tower not found.' });
    if (!canReadProject(role)) return res.status(403).json({ error: 'Private dungeon: access denied.' });

    const [dungeon, collaborators] = await Promise.all([
      formatDungeon(project, req.user.id, role),
      listCollaboratorsForProject('dungeon', req.params.id),
    ]);
    res.json({ dungeon, collaborators });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const name = String(req.body?.name || 'Obsidian Spire').trim().slice(0, 100) || 'Obsidian Spire';
    const description = String(req.body?.description || '').slice(0, 500);
    const theme = String(req.body?.theme || 'obsidian-spire').slice(0, 40);

    const f1 = crypto.randomUUID(), f2 = crypto.randomUUID(), f3 = crypto.randomUUID();
    const defaultNodes = req.body?.nodes
      ? sanitizeNodes(req.body.nodes)
      : [
          { id: f1, label: 'Floor 1: Gate of Ash', x: 180, y: 340, radius: 48, order: 1, quizId: '', rewardPoints: 500, timeLimitOverride: 0, passPercentage: 0 },
          { id: f2, label: 'Floor 2: Crypt Vault', x: 400, y: 240, radius: 52, order: 2, quizId: '', rewardPoints: 1000, timeLimitOverride: 0, passPercentage: 0 },
          { id: f3, label: 'Floor 3: Sovereign Throne', x: 640, y: 150, radius: 58, order: 3, quizId: '', rewardPoints: 2000, timeLimitOverride: 0, passPercentage: 0 },
        ];
    const validIds = new Set(defaultNodes.map((n) => n.id));
    const defaultEdges = req.body?.edges
      ? sanitizeEdges(req.body.edges, validIds)
      : [{ id: crypto.randomUUID(), fromId: f1, toId: f2 }, { id: crypto.randomUUID(), fromId: f2, toId: f3 }];

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await run(
      `INSERT INTO dungeons (id, owner_id, name, description, theme, nodes_json, edges_json, viewport_json, is_private, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`,
      [id, req.user.id, name, description, theme, JSON.stringify(defaultNodes), JSON.stringify(defaultEdges), JSON.stringify({ x: 0, y: 0, zoom: 1 }), now, now]
    );

    const created = await queryOne('SELECT * FROM dungeons WHERE id = ?', [id]);
    res.status(201).json({ dungeon: await formatDungeon(created, req.user.id, 'owner') });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { exists, role, project } = await getProjectRole('dungeon', req.params.id, req.user.id);
    if (!exists) return res.status(404).json({ error: 'Dungeon not found.' });
    if (!canEditProject(role)) return res.status(403).json({ error: 'Only owners and editors can modify this dungeon.' });

    const name = req.body?.name !== undefined ? (String(req.body.name).trim().slice(0, 100) || 'Untitled Dungeon') : project.name;
    const description = req.body?.description !== undefined ? String(req.body.description).slice(0, 500) : project.description;
    const theme = req.body?.theme !== undefined ? String(req.body.theme).slice(0, 40) : project.theme;

    let nodes = JSON.parse(project.nodes_json || '[]');
    if (req.body?.nodes !== undefined) nodes = sanitizeNodes(req.body.nodes);
    const validIds = new Set(nodes.map((n) => n.id));
    let edges = JSON.parse(project.edges_json || '[]');
    edges = req.body?.edges !== undefined ? sanitizeEdges(req.body.edges, validIds) : sanitizeEdges(edges, validIds);

    let viewport = JSON.parse(project.viewport_json || '{"x":0,"y":0,"zoom":1}');
    if (req.body?.viewport && typeof req.body.viewport === 'object') {
      viewport = { x: Number(req.body.viewport.x || 0), y: Number(req.body.viewport.y || 0), zoom: Math.max(0.35, Math.min(2.2, Number(req.body.viewport.zoom || 1))) };
    }

    const now = new Date().toISOString();
    const nextVersion = Number(project.version || 1) + 1;
    await run(
      `UPDATE dungeons SET name = ?, description = ?, theme = ?, nodes_json = ?, edges_json = ?, viewport_json = ?, version = ?, updated_at = ? WHERE id = ?`,
      [name, description, theme, JSON.stringify(nodes), JSON.stringify(edges), JSON.stringify(viewport), nextVersion, now, project.id]
    );

    const updated = await queryOne('SELECT * FROM dungeons WHERE id = ?', [project.id]);
    const formatted = await formatDungeon(updated, req.user.id, role);

    const io = req.app.get('io');
    if (io) {
      io.to(`collab:dungeon:${project.id}`).emit('collab:dungeon:synced', {
        dungeon: { ...formatted, nodes },
        updatedBy: { id: req.user.id, nickname: req.user.nickname },
      });
    }
    res.json({ dungeon: formatted });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/reset-progress', async (req, res, next) => {
  try {
    const { exists, role, project } = await getProjectRole('dungeon', req.params.id, req.user.id);
    if (!exists) return res.status(404).json({ error: 'Dungeon not found.' });
    if (!canReadProject(role)) return res.status(403).json({ error: 'Access denied.' });

    await run('DELETE FROM user_floor_progress WHERE user_id = ? AND dungeon_id = ?', [req.user.id, project.id]);
    const updated = await queryOne('SELECT * FROM dungeons WHERE id = ?', [project.id]);
    res.json({ dungeon: await formatDungeon(updated, req.user.id, role) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { exists, role, project } = await getProjectRole('dungeon', req.params.id, req.user.id);
    if (!exists) return res.status(404).json({ error: 'Dungeon not found.' });
    if (!canManageProject(role)) return res.status(403).json({ error: 'Only the owner can delete this dungeon.' });

    await run("DELETE FROM collaborators WHERE project_type = 'dungeon' AND project_id = ?", [project.id]);
    await run("DELETE FROM invite_links WHERE project_type = 'dungeon' AND project_id = ?", [project.id]);
    await run('DELETE FROM dungeons WHERE id = ?', [project.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
