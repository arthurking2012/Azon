import express from 'express';
import { queryAll, queryOne } from '../db.js';
import { requireAuth } from '../auth.js';

const router = express.Router();
router.use(requireAuth);

router.get('/summary', (req, res) => {
  const quizCount = queryOne('SELECT COUNT(*) AS count FROM quizzes WHERE owner_id = ?', [req.user.id])?.count || 0;
  const dungeonCount = queryOne('SELECT COUNT(*) AS count FROM dungeons WHERE owner_id = ?', [req.user.id])?.count || 0;
  const sharedCount = queryOne('SELECT COUNT(*) AS count FROM collaborators WHERE user_id = ?', [req.user.id])?.count || 0;

  const historyRows = queryAll(
    `SELECT gh.*, ghp.score AS my_score, ghp.rank AS my_rank, ghp.correct_count AS my_correct, ghp.total_questions AS my_total
     FROM game_history_participants ghp
     JOIN game_history gh ON gh.id = ghp.history_id
     WHERE ghp.user_id = ?
     ORDER BY gh.played_at DESC
     LIMIT 30`,
    [req.user.id]
  );

  const hostedRows = queryAll(
    `SELECT gh.*
     FROM game_history gh
     WHERE gh.host_id = ?
     ORDER BY gh.played_at DESC
     LIMIT 30`,
    [req.user.id]
  );

  // Merge hosted & participated histories without duplicates
  const historyMap = new Map();
  for (const r of historyRows) {
    historyMap.set(r.id, {
      id: r.id,
      pin: r.pin,
      quizId: r.quiz_id,
      quizTitle: r.quiz_title,
      dungeonId: r.dungeon_id,
      dungeonName: r.dungeon_name,
      nodeLabel: r.node_label,
      hostNickname: r.host_nickname,
      myScore: r.my_score,
      myRank: r.my_rank,
      myCorrect: r.my_correct,
      myTotal: r.my_total,
      players: JSON.parse(r.players_json || '[]'),
      playedAt: r.played_at,
      wasHost: r.host_id === req.user.id,
    });
  }
  for (const r of hostedRows) {
    if (!historyMap.has(r.id)) {
      historyMap.set(r.id, {
        id: r.id,
        pin: r.pin,
        quizId: r.quiz_id,
        quizTitle: r.quiz_title,
        dungeonId: r.dungeon_id,
        dungeonName: r.dungeon_name,
        nodeLabel: r.node_label,
        hostNickname: r.host_nickname,
        myScore: null,
        myRank: null,
        myCorrect: null,
        myTotal: null,
        players: JSON.parse(r.players_json || '[]'),
        playedAt: r.played_at,
        wasHost: true,
      });
    }
  }

  const history = [...historyMap.values()].sort((a, b) => (a.playedAt < b.playedAt ? 1 : -1));

  // Personal leaderboard: top matches & personal performance + friends played with
  const personalMatches = queryAll(
    `SELECT ghp.score, ghp.rank, ghp.correct_count, ghp.total_questions, gh.quiz_title, gh.played_at
     FROM game_history_participants ghp
     JOIN game_history gh ON gh.id = ghp.history_id
     WHERE ghp.user_id = ?
     ORDER BY ghp.score DESC
     LIMIT 10`,
    [req.user.id]
  );

  const avgAccuracy = historyRows.length > 0
    ? Math.round(
        (historyRows.reduce((acc, r) => acc + (r.my_total > 0 ? r.my_correct / r.my_total : 0), 0) /
          historyRows.length) *
          100
      )
    : 0;

  res.json({
    stats: {
      quizCount: Number(quizCount),
      dungeonCount: Number(dungeonCount),
      sharedCount: Number(sharedCount),
      totalPoints: req.user.totalPoints,
      gamesPlayed: req.user.gamesPlayed,
      wins: req.user.wins,
      floorsCompleted: req.user.floorsCompleted,
      avgAccuracy,
    },
    history,
    personalBestMatches: personalMatches,
  });
});

export default router;
