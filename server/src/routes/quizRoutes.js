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

const router = express.Router();
router.use(requireAuth);

async function formatQuiz(row, role = 'owner') {
  let questions = [];
  try { questions = JSON.parse(row.questions_json || '[]'); } catch { questions = []; }
  const owner = await queryOne('SELECT id, nickname, avatar_url FROM users WHERE id = ?', [row.owner_id]);
  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerNickname: owner?.nickname || 'Unknown',
    ownerAvatarUrl: owner?.avatar_url || '/avatars/warrior-kael.jpg',
    title: row.title,
    description: row.description || '',
    theme: row.theme || 'obsidian',
    questions,
    questionCount: questions.length,
    isPrivate: Boolean(row.is_private),
    version: Number(row.version || 1),
    role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function sanitizeQuestions(rawQuestions) {
  if (!Array.isArray(rawQuestions)) return [];
  const allowedTypes = new Set(['multiple_choice', 'true_false', 'correct_incorrect', 'type_answer', 'image_choice']);
  return rawQuestions.slice(0, 100).map((q, idx) => {
    const type = allowedTypes.has(q?.type) ? q.type : 'multiple_choice';
    const options = Array.isArray(q?.options)
      ? q.options.slice(0, 6).map((opt, oIdx) => ({
          id: String(opt?.id || `opt-${idx}-${oIdx}`),
          text: String(opt?.text ?? '').slice(0, 200),
          isCorrect: Boolean(opt?.isCorrect),
        }))
      : [];
    const acceptedAnswers = Array.isArray(q?.acceptedAnswers)
      ? q.acceptedAnswers.map((a) => String(a || '').trim()).filter(Boolean).slice(0, 12)
      : [];
    return {
      id: String(q?.id || crypto.randomUUID()),
      type,
      text: String(q?.text ?? '').slice(0, 500),
      imageUrl: q?.imageUrl ? String(q.imageUrl).slice(0, 500) : '',
      options,
      acceptedAnswers,
      timeLimit: Math.max(5, Math.min(180, Number(q?.timeLimit || 20))),
      points: Math.max(0, Math.min(10000, Number(q?.points ?? 1000))),
    };
  });
}

router.get('/', async (req, res, next) => {
  try {
    const search = String(req.query.q || '').trim().toLowerCase();
    const ownedRows = await queryAll('SELECT * FROM quizzes WHERE owner_id = ? ORDER BY updated_at DESC', [req.user.id]);
    const sharedRows = await queryAll(
      `SELECT q.*, c.role AS collab_role
       FROM collaborators c
       JOIN quizzes q ON q.id = c.project_id
       WHERE c.project_type = 'quiz' AND c.user_id = ?
       ORDER BY q.updated_at DESC`,
      [req.user.id]
    );

    const owned = await Promise.all(ownedRows.map((r) => formatQuiz(r, 'owner')));
    const shared = await Promise.all(sharedRows.map((r) => formatQuiz(r, r.collab_role)));
    const combined = [...owned, ...shared].filter((q) =>
      !search || q.title.toLowerCase().includes(search) || q.description.toLowerCase().includes(search)
    );
    res.json({ quizzes: combined });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const { exists, role, project } = await getProjectRole('quiz', req.params.id, req.user.id);
    if (!exists) return res.status(404).json({ error: 'Quiz not found.' });
    if (!canReadProject(role)) return res.status(403).json({ error: 'Private quiz: access denied.' });

    const [quiz, collaborators] = await Promise.all([
      formatQuiz(project, role),
      listCollaboratorsForProject('quiz', req.params.id),
    ]);
    res.json({ quiz, collaborators });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const title = String(req.body?.title || 'Untitled Arcane Quiz').trim().slice(0, 120) || 'Untitled Arcane Quiz';
    const description = String(req.body?.description || '').slice(0, 500);
    const theme = String(req.body?.theme || 'obsidian').slice(0, 40);
    const questions = sanitizeQuestions(req.body?.questions || [
      {
        id: crypto.randomUUID(),
        type: 'multiple_choice',
        text: 'Which ancient sigil opens the First Gate of Azons?',
        imageUrl: '',
        options: [
          { id: crypto.randomUUID(), text: 'Sun Crest', isCorrect: true },
          { id: crypto.randomUUID(), text: 'Iron Thorn', isCorrect: false },
          { id: crypto.randomUUID(), text: 'Frost Rune', isCorrect: false },
          { id: crypto.randomUUID(), text: 'Void Seal', isCorrect: false },
        ],
        acceptedAnswers: [],
        timeLimit: 20,
        points: 1000,
      },
    ]);

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await run(
      `INSERT INTO quizzes (id, owner_id, title, description, theme, questions_json, is_private, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`,
      [id, req.user.id, title, description, theme, JSON.stringify(questions), now, now]
    );

    const created = await queryOne('SELECT * FROM quizzes WHERE id = ?', [id]);
    res.status(201).json({ quiz: await formatQuiz(created, 'owner') });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { exists, role, project } = await getProjectRole('quiz', req.params.id, req.user.id);
    if (!exists) return res.status(404).json({ error: 'Quiz not found.' });
    if (!canEditProject(role)) return res.status(403).json({ error: 'Only owners and editors can modify this quiz.' });

    const title = req.body?.title !== undefined ? (String(req.body.title).trim().slice(0, 120) || 'Untitled Quiz') : project.title;
    const description = req.body?.description !== undefined ? String(req.body.description).slice(0, 500) : project.description;
    const theme = req.body?.theme !== undefined ? String(req.body.theme).slice(0, 40) : project.theme;
    const questionsJson = req.body?.questions !== undefined ? JSON.stringify(sanitizeQuestions(req.body.questions)) : project.questions_json;

    const now = new Date().toISOString();
    const nextVersion = Number(project.version || 1) + 1;

    await run(
      `UPDATE quizzes SET title = ?, description = ?, theme = ?, questions_json = ?, version = ?, updated_at = ? WHERE id = ?`,
      [title, description, theme, questionsJson, nextVersion, now, project.id]
    );

    const updated = await queryOne('SELECT * FROM quizzes WHERE id = ?', [project.id]);
    const formatted = await formatQuiz(updated, role);

    const io = req.app.get('io');
    if (io) {
      io.to(`collab:quiz:${project.id}`).emit('collab:quiz:synced', {
        quiz: formatted,
        updatedBy: { id: req.user.id, nickname: req.user.nickname },
      });
    }
    res.json({ quiz: formatted });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/duplicate', async (req, res, next) => {
  try {
    const { exists, role, project } = await getProjectRole('quiz', req.params.id, req.user.id);
    if (!exists) return res.status(404).json({ error: 'Quiz not found.' });
    if (!canReadProject(role)) return res.status(403).json({ error: 'Access denied.' });

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const copyTitle = `${project.title} (Copy)`.slice(0, 120);

    await run(
      `INSERT INTO quizzes (id, owner_id, title, description, theme, questions_json, is_private, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`,
      [id, req.user.id, copyTitle, project.description, project.theme, project.questions_json, now, now]
    );

    const created = await queryOne('SELECT * FROM quizzes WHERE id = ?', [id]);
    res.status(201).json({ quiz: await formatQuiz(created, 'owner') });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { exists, role, project } = await getProjectRole('quiz', req.params.id, req.user.id);
    if (!exists) return res.status(404).json({ error: 'Quiz not found.' });
    if (!canManageProject(role)) return res.status(403).json({ error: 'Only the owner can delete this quiz.' });

    await run("DELETE FROM collaborators WHERE project_type = 'quiz' AND project_id = ?", [project.id]);
    await run("DELETE FROM invite_links WHERE project_type = 'quiz' AND project_id = ?", [project.id]);
    await run('DELETE FROM quizzes WHERE id = ?', [project.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
