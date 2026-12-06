import express from 'express';
import crypto from 'crypto';
import { queryAll, queryOne, run } from '../db.js';
import { requireAuth } from '../auth.js';
import {
  canManageProject,
  canReadProject,
  getProjectRecord,
  getProjectRole,
  listCollaboratorsForProject,
} from '../permissions.js';

const router = express.Router();
router.use(requireAuth);

const validType = (t) => t === 'quiz' || t === 'dungeon';

router.get('/shared-with-me', async (req, res, next) => {
  try {
    const [sharedQuizzes, sharedDungeons] = await Promise.all([
      queryAll(
        `SELECT q.id, q.title, q.description, q.theme, q.updated_at, c.role, u.nickname AS owner_nickname, u.avatar_url AS owner_avatar
         FROM collaborators c JOIN quizzes q ON q.id = c.project_id JOIN users u ON u.id = q.owner_id
         WHERE c.project_type = 'quiz' AND c.user_id = ? ORDER BY q.updated_at DESC`,
        [req.user.id]
      ),
      queryAll(
        `SELECT d.id, d.name AS title, d.description, d.theme, d.updated_at, c.role, u.nickname AS owner_nickname, u.avatar_url AS owner_avatar
         FROM collaborators c JOIN dungeons d ON d.id = c.project_id JOIN users u ON u.id = d.owner_id
         WHERE c.project_type = 'dungeon' AND c.user_id = ? ORDER BY d.updated_at DESC`,
        [req.user.id]
      ),
    ]);
    res.json({
      projects: [
        ...sharedDungeons.map((r) => ({ ...r, projectType: 'dungeon' })),
        ...sharedQuizzes.map((r) => ({ ...r, projectType: 'quiz' })),
      ],
    });
  } catch (err) {
    next(err);
  }
});

router.get('/invite/:token', async (req, res, next) => {
  try {
    const invite = await queryOne('SELECT * FROM invite_links WHERE token = ?', [req.params.token]);
    if (!invite || invite.revoked) return res.status(404).json({ error: 'This invitation link is invalid or has been revoked.' });

    const project = await getProjectRecord(invite.project_type, invite.project_id);
    if (!project) return res.status(404).json({ error: 'The invited project no longer exists.' });

    const owner = await queryOne('SELECT id, nickname, avatar_url FROM users WHERE id = ?', [project.owner_id]);
    res.json({
      invite: {
        token: invite.token,
        projectType: invite.project_type,
        projectId: invite.project_id,
        projectTitle: invite.project_type === 'quiz' ? project.title : project.name,
        role: invite.role,
        ownerNickname: owner?.nickname || 'Unknown',
        ownerAvatarUrl: owner?.avatar_url || '/avatars/warrior-kael.jpg',
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/invite/:token/accept', async (req, res, next) => {
  try {
    const invite = await queryOne('SELECT * FROM invite_links WHERE token = ?', [req.params.token]);
    if (!invite || invite.revoked) return res.status(404).json({ error: 'This invitation link is invalid or has been revoked.' });

    const project = await getProjectRecord(invite.project_type, invite.project_id);
    if (!project) return res.status(404).json({ error: 'Project no longer exists.' });

    if (project.owner_id !== req.user.id) {
      const existing = await queryOne(
        'SELECT * FROM collaborators WHERE project_type = ? AND project_id = ? AND user_id = ?',
        [invite.project_type, invite.project_id, req.user.id]
      );
      if (existing) {
        if (existing.role === 'viewer' && invite.role === 'editor') {
          await run('UPDATE collaborators SET role = ? WHERE id = ?', ['editor', existing.id]);
        }
      } else {
        await run(
          `INSERT INTO collaborators (id, project_type, project_id, user_id, role, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [crypto.randomUUID(), invite.project_type, invite.project_id, req.user.id, invite.role, invite.created_by, new Date().toISOString()]
        );
      }
    }

    const io = req.app.get('io');
    if (io) {
      io.to(`collab:${invite.project_type}:${invite.project_id}`).emit('collab:members:changed', {
        collaborators: await listCollaboratorsForProject(invite.project_type, invite.project_id),
      });
    }

    res.json({
      ok: true,
      projectType: invite.project_type,
      projectId: invite.project_id,
      role: project.owner_id === req.user.id ? 'owner' : invite.role,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:projectType/:projectId', async (req, res, next) => {
  try {
    const { projectType, projectId } = req.params;
    if (!validType(projectType)) return res.status(400).json({ error: 'Invalid project type.' });

    const { exists, role, project } = await getProjectRole(projectType, projectId, req.user.id);
    if (!exists) return res.status(404).json({ error: 'Project not found.' });
    if (!canReadProject(role)) return res.status(403).json({ error: 'Access denied.' });

    const [owner, collaborators, invites] = await Promise.all([
      queryOne('SELECT id, nickname, avatar_id, avatar_url FROM users WHERE id = ?', [project.owner_id]),
      listCollaboratorsForProject(projectType, projectId),
      canManageProject(role)
        ? queryAll('SELECT id, token, role, revoked, created_at FROM invite_links WHERE project_type = ? AND project_id = ? AND revoked = 0 ORDER BY created_at DESC', [projectType, projectId])
        : Promise.resolve([]),
    ]);

    res.json({
      role,
      owner: owner ? { id: owner.id, nickname: owner.nickname, avatarUrl: owner.avatar_url } : null,
      collaborators,
      invites,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:projectType/:projectId/invite', async (req, res, next) => {
  try {
    const { projectType, projectId } = req.params;
    if (!validType(projectType)) return res.status(400).json({ error: 'Invalid project type.' });

    const { exists, role } = await getProjectRole(projectType, projectId, req.user.id);
    if (!exists) return res.status(404).json({ error: 'Project not found.' });
    if (!canManageProject(role)) return res.status(403).json({ error: 'Only the project owner can generate invitation links.' });

    const inviteRole = req.body?.role === 'viewer' ? 'viewer' : 'editor';
    const id = crypto.randomUUID();
    const token = crypto.randomBytes(24).toString('hex');
    const now = new Date().toISOString();

    await run(
      `INSERT INTO invite_links (id, token, project_type, project_id, role, created_by, revoked, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
      [id, token, projectType, projectId, inviteRole, req.user.id, now]
    );
    res.status(201).json({ invite: { id, token, role: inviteRole, revoked: 0, created_at: now } });
  } catch (err) {
    next(err);
  }
});

router.post('/:projectType/:projectId/revoke/:inviteId', async (req, res, next) => {
  try {
    const { projectType, projectId, inviteId } = req.params;
    if (!validType(projectType)) return res.status(400).json({ error: 'Invalid project type.' });

    const { exists, role } = await getProjectRole(projectType, projectId, req.user.id);
    if (!exists) return res.status(404).json({ error: 'Project not found.' });
    if (!canManageProject(role)) return res.status(403).json({ error: 'Only the owner can revoke invites.' });

    await run('UPDATE invite_links SET revoked = 1 WHERE id = ? AND project_type = ? AND project_id = ?', [inviteId, projectType, projectId]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.patch('/:projectType/:projectId/member/:memberUserId', async (req, res, next) => {
  try {
    const { projectType, projectId, memberUserId } = req.params;
    if (!validType(projectType)) return res.status(400).json({ error: 'Invalid project type.' });

    const { exists, role } = await getProjectRole(projectType, projectId, req.user.id);
    if (!exists) return res.status(404).json({ error: 'Project not found.' });
    if (!canManageProject(role)) return res.status(403).json({ error: 'Only the owner can change roles.' });

    const newRole = req.body?.role === 'viewer' ? 'viewer' : 'editor';
    await run('UPDATE collaborators SET role = ? WHERE project_type = ? AND project_id = ? AND user_id = ?', [newRole, projectType, projectId, memberUserId]);

    const collaborators = await listCollaboratorsForProject(projectType, projectId);
    req.app.get('io')?.to(`collab:${projectType}:${projectId}`).emit('collab:members:changed', { collaborators });
    res.json({ collaborators });
  } catch (err) {
    next(err);
  }
});

router.delete('/:projectType/:projectId/member/:memberUserId', async (req, res, next) => {
  try {
    const { projectType, projectId, memberUserId } = req.params;
    if (!validType(projectType)) return res.status(400).json({ error: 'Invalid project type.' });

    const { exists, role } = await getProjectRole(projectType, projectId, req.user.id);
    if (!exists) return res.status(404).json({ error: 'Project not found.' });
    if (!canManageProject(role) && memberUserId !== req.user.id) return res.status(403).json({ error: 'Only the owner can remove collaborators.' });

    await run('DELETE FROM collaborators WHERE project_type = ? AND project_id = ? AND user_id = ?', [projectType, projectId, memberUserId]);
    const collaborators = await listCollaboratorsForProject(projectType, projectId);
    const io = req.app.get('io');
    if (io) {
      io.to(`collab:${projectType}:${projectId}`).emit('collab:members:changed', { collaborators });
      io.to(`collab:${projectType}:${projectId}`).emit('collab:member:removed', { userId: memberUserId });
    }
    res.json({ collaborators });
  } catch (err) {
    next(err);
  }
});

export default router;
