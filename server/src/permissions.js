import { queryAll, queryOne } from './db.js';

export async function getProjectRecord(projectType, projectId) {
  if (projectType === 'quiz') return queryOne('SELECT * FROM quizzes WHERE id = ?', [projectId]);
  if (projectType === 'dungeon') return queryOne('SELECT * FROM dungeons WHERE id = ?', [projectId]);
  return null;
}

export async function getProjectRole(projectType, projectId, userId) {
  const project = await getProjectRecord(projectType, projectId);
  if (!project) return { exists: false, role: null, project: null };
  if (project.owner_id === userId) return { exists: true, role: 'owner', project };

  const collab = await queryOne(
    'SELECT role FROM collaborators WHERE project_type = ? AND project_id = ? AND user_id = ?',
    [projectType, projectId, userId]
  );
  if (!collab) return { exists: true, role: null, project };
  return { exists: true, role: collab.role, project };
}

export function canReadProject(role) {
  return role === 'owner' || role === 'editor' || role === 'viewer';
}

export function canEditProject(role) {
  return role === 'owner' || role === 'editor';
}

export function canManageProject(role) {
  return role === 'owner';
}

export async function listCollaboratorsForProject(projectType, projectId) {
  const rows = await queryAll(
    `SELECT c.id, c.role, c.created_at, u.id AS user_id, u.nickname, u.avatar_id, u.avatar_url
     FROM collaborators c
     JOIN users u ON u.id = c.user_id
     WHERE c.project_type = ? AND c.project_id = ?
     ORDER BY c.created_at ASC`,
    [projectType, projectId]
  );
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    nickname: r.nickname,
    avatarId: r.avatar_id,
    avatarUrl: r.avatar_url,
    role: r.role,
    createdAt: r.created_at,
  }));
}
