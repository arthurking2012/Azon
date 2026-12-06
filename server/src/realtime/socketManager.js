import crypto from 'crypto';
import { verifyAuthToken } from '../auth.js';
import { queryOne, run, withTransaction } from '../db.js';
import { canEditProject, canReadProject, getProjectRole, listCollaboratorsForProject } from '../permissions.js';
import { findAvatarById } from '../avatars.js';
import { markFloorCompleted } from '../utils/dungeonProgress.js';

const activeGames = new Map();
const collabPresence = new Map();

const safeJson = (str, fallback = []) => { try { return JSON.parse(str || ''); } catch { return fallback; } };
const effTime = (game, q) => (game.timeLimitOverride > 0 ? game.timeLimitOverride : Number(q?.timeLimit || 20));

function generatePin() {
  for (let i = 0; i < 50; i++) {
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    if (!activeGames.has(pin)) return pin;
  }
  return String(Date.now()).slice(-6);
}

function getLobbySnapshot(game) {
  const players = [...game.players.values()].map(({ playerToken, userId, nickname, avatarId, avatarUrl, ready, connected, score, correctCount }) => ({
    playerToken, userId, nickname, avatarId, avatarUrl, ready, connected, score, correctCount,
  }));
  return {
    pin: game.pin, quizId: game.quizId, quizTitle: game.quizTitle, questionCount: game.questions.length,
    dungeonId: game.dungeonId, dungeonName: game.dungeonName, nodeId: game.nodeId, nodeLabel: game.nodeLabel,
    floorRewardPoints: game.floorRewardPoints, hostId: game.hostId, hostNickname: game.hostNickname,
    hostAvatarUrl: game.hostAvatarUrl, phase: game.phase, currentQuestionIndex: game.currentQuestionIndex,
    players, playerCount: players.length, connectedCount: players.filter((p) => p.connected).length,
  };
}

function getLeaderboard(game) {
  return [...game.players.values()]
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : b.correctCount - a.correctCount))
    .map((p, idx) => ({
      rank: idx + 1, playerToken: p.playerToken, userId: p.userId, nickname: p.nickname,
      avatarId: p.avatarId, avatarUrl: p.avatarUrl, score: p.score, correctCount: p.correctCount, streak: p.streak, connected: p.connected,
    }));
}

function sanitizeQuestion(q, index, total, startedAt, endsAt, timeLimit) {
  return {
    index, total, id: q.id, type: q.type, text: q.text, imageUrl: q.imageUrl || '',
    options: (q.options || []).map((o) => ({ id: o.id, text: o.text })), timeLimit, points: q.points, startedAt, endsAt,
  };
}

function getHostSubmissions(game, qIndex) {
  return [...game.players.values()].map((p) => {
    const ans = p.answers.get(qIndex);
    return {
      playerToken: p.playerToken, nickname: p.nickname, avatarUrl: p.avatarUrl, answered: Boolean(ans),
      isCorrect: ans ? ans.isCorrect : null, pointsEarned: ans ? ans.pointsEarned : 0, choiceId: ans?.choiceId || null, textAnswer: ans?.textAnswer || null,
    };
  });
}

function emitPresence(io, roomKey) {
  io.to(roomKey).emit('collab:presence', { members: [...(collabPresence.get(roomKey)?.values() || [])] });
}

export function setupSocketServer(io) {
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (token) {
        const payload = verifyAuthToken(token);
        if (payload?.sub) {
          const u = await queryOne('SELECT id, nickname, avatar_id, avatar_url FROM users WHERE id = ?', [payload.sub]);
          if (u) socket.data.user = { id: u.id, nickname: u.nickname, avatarId: u.avatar_id, avatarUrl: u.avatar_url };
        }
      }
      next();
    } catch {
      next();
    }
  });

  function startQuestion(pin, qIndex) {
    const game = activeGames.get(pin);
    if (!game) return;
    clearTimeout(game.timerHandle);
    const q = game.questions[qIndex];
    if (!q) {
      finishGame(pin).catch((e) => console.error('finishGame error:', e));
      return;
    }

    const limit = effTime(game, q);
    const startedAt = Date.now();
    const endsAt = startedAt + limit * 1000;
    Object.assign(game, { phase: 'question', currentQuestionIndex: qIndex, questionStartedAt: startedAt, questionEndsAt: endsAt });

    const payload = sanitizeQuestion(q, qIndex, game.questions.length, startedAt, endsAt, limit);
    io.to(`game:${pin}`).emit('game:question', { question: payload, lobby: getLobbySnapshot(game) });
    io.to(`game-host:${pin}`).emit('game:host:question', {
      question: { ...payload, correctOptionIds: (q.options || []).filter((o) => o.isCorrect).map((o) => o.id), acceptedAnswers: q.acceptedAnswers || [] },
      submissions: getHostSubmissions(game, qIndex),
    });
    game.timerHandle = setTimeout(() => revealQuestion(pin), limit * 1000 + 150);
  }

  function revealQuestion(pin) {
    const game = activeGames.get(pin);
    if (!game || game.phase !== 'question') return;
    clearTimeout(game.timerHandle);
    game.phase = 'reveal';

    const qIndex = game.currentQuestionIndex;
    const q = game.questions[qIndex];
    const correctOptionIds = (q.options || []).filter((o) => o.isCorrect).map((o) => o.id);
    const acceptedAnswers = q.acceptedAnswers || [];
    const leaderboard = getLeaderboard(game);
    const distribution = Object.fromEntries((q.options || []).map((o) => [o.id, 0]));
    for (const p of game.players.values()) {
      const cid = p.answers.get(qIndex)?.choiceId;
      if (cid && distribution[cid] !== undefined) distribution[cid] += 1;
    }

    for (const p of game.players.values()) {
      const ans = p.answers.get(qIndex);
      const rank = leaderboard.find((l) => l.playerToken === p.playerToken)?.rank || null;
      if (p.socketId) {
        io.to(p.socketId).emit('game:reveal', {
          questionIndex: qIndex, correctOptionIds, acceptedAnswers, distribution,
          yourResult: { answered: Boolean(ans), isCorrect: Boolean(ans?.isCorrect), pointsEarned: ans?.pointsEarned || 0, totalScore: p.score, rank, streak: p.streak },
          leaderboard: leaderboard.slice(0, 10), isLastQuestion: qIndex >= game.questions.length - 1,
        });
      }
    }
    io.to(`game-host:${pin}`).emit('game:host:reveal', {
      questionIndex: qIndex, correctOptionIds, acceptedAnswers, distribution,
      submissions: getHostSubmissions(game, qIndex), leaderboard, isLastQuestion: qIndex >= game.questions.length - 1,
    });
  }

  async function finishGame(pin) {
    const game = activeGames.get(pin);
    if (!game || game.phase === 'finished') return;
    clearTimeout(game.timerHandle);
    game.phase = 'finished';

    const leaderboard = getLeaderboard(game);
    const totalQ = game.questions.length;
    const now = new Date().toISOString();
    const historyId = crypto.randomUUID();

    const playersSummary = leaderboard.map((e) => ({
      userId: e.userId, nickname: e.nickname, avatarUrl: e.avatarUrl, score: e.score, rank: e.rank,
      correctCount: e.correctCount, totalQuestions: totalQ, accuracy: totalQ > 0 ? Math.round((e.correctCount / totalQ) * 100) : 0,
    }));

    const questionsSummary = game.questions.map((q, idx) => ({
      id: q.id, text: q.text, type: q.type,
      correctOptionTexts: (q.options || []).filter((o) => o.isCorrect).map((o) => o.text),
      acceptedAnswers: q.acceptedAnswers || [],
      correctCount: [...game.players.values()].filter((p) => p.answers.get(idx)?.isCorrect).length,
      totalPlayers: game.players.size,
    }));

    const dungeonUnlocksByUser = {};
    await withTransaction(async () => {
      await run('UPDATE game_sessions SET status = ?, ended_at = ? WHERE id = ?', ['finished', now, game.sessionId]);
      await run(
        `INSERT INTO game_history (id, session_id, pin, quiz_id, quiz_title, dungeon_id, dungeon_name, node_id, node_label, host_id, host_nickname, players_json, questions_summary_json, played_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [historyId, game.sessionId, game.pin, game.quizId, game.quizTitle, game.dungeonId || null, game.dungeonName || null, game.nodeId || null, game.nodeLabel || null, game.hostId, game.hostNickname, JSON.stringify(playersSummary), JSON.stringify(questionsSummary), now]
      );

      const grantFloor = async (uid, score, accuracy) => {
        if (!game.dungeonId || !game.nodeId || accuracy < (game.passPercentage || 0)) return;
        const prog = await markFloorCompleted({ userId: uid, dungeonId: game.dungeonId, nodeId: game.nodeId, score: score + Number(game.floorRewardPoints || 0), accuracy });
        if (prog) {
          dungeonUnlocksByUser[uid] = prog;
          if (prog.isNewCompletion && prog.floorRewardPoints > 0) {
            await run('UPDATE users SET total_points = total_points + ? WHERE id = ?', [prog.floorRewardPoints, uid]);
          }
        }
      };

      for (const p of playersSummary) {
        await run(
          `INSERT INTO game_history_participants (id, history_id, user_id, nickname, avatar_url, score, rank, correct_count, total_questions) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [crypto.randomUUID(), historyId, p.userId || null, p.nickname, p.avatarUrl, p.score, p.rank, p.correctCount, totalQ]
        );
        if (p.userId) {
          await run('UPDATE users SET total_points = total_points + ?, games_played = games_played + 1, wins = wins + ? WHERE id = ?', [p.score, p.rank === 1 ? 1 : 0, p.userId]);
          await grantFloor(p.userId, p.score, p.accuracy);
        }
      }
      if (!dungeonUnlocksByUser[game.hostId]) {
        const bestAcc = playersSummary.length ? Math.max(...playersSummary.map((p) => p.accuracy)) : 100;
        const bestScore = playersSummary.length ? Math.max(...playersSummary.map((p) => p.score)) : 0;
        await grantFloor(game.hostId, bestScore, bestAcc);
      }
    });

    io.to(`game:${pin}`).emit('game:finished', {
      historyId, pin, quizTitle: game.quizTitle, dungeonId: game.dungeonId, dungeonName: game.dungeonName,
      nodeId: game.nodeId, nodeLabel: game.nodeLabel, floorRewardPoints: game.floorRewardPoints,
      leaderboard: playersSummary, questionsSummary, dungeonUnlocksByUser,
    });
    setTimeout(() => activeGames.delete(pin), 30 * 60 * 1000);
  }

  io.on('connection', (socket) => {
    socket.on('collab:join', async ({ projectType, projectId }, cb) => {
      try {
        const user = socket.data.user;
        if (!user) return cb?.({ error: 'Authentication required.' });
        const { exists, role } = await getProjectRole(projectType, projectId, user.id);
        if (!exists || !canReadProject(role)) return cb?.({ error: 'Access denied.' });

        const roomKey = `collab:${projectType}:${projectId}`;
        socket.join(roomKey);
        if (!collabPresence.has(roomKey)) collabPresence.set(roomKey, new Map());
        collabPresence.get(roomKey).set(socket.id, { socketId: socket.id, userId: user.id, nickname: user.nickname, avatarUrl: user.avatarUrl, role, activity: role === 'viewer' ? 'Viewing' : 'Connected' });
        emitPresence(io, roomKey);
        cb?.({ ok: true, role, collaborators: await listCollaboratorsForProject(projectType, projectId) });
      } catch (err) {
        cb?.({ error: err.message });
      }
    });

    socket.on('collab:leave', ({ projectType, projectId }) => {
      const roomKey = `collab:${projectType}:${projectId}`;
      socket.leave(roomKey);
      if (collabPresence.get(roomKey)?.delete(socket.id)) emitPresence(io, roomKey);
    });

    socket.on('collab:activity', ({ projectType, projectId, activity }) => {
      const roomKey = `collab:${projectType}:${projectId}`;
      const entry = collabPresence.get(roomKey)?.get(socket.id);
      if (entry) { entry.activity = String(activity || 'Editing').slice(0, 60); emitPresence(io, roomKey); }
    });

    socket.on('collab:patch', async ({ projectType, projectId, patch }) => {
      const user = socket.data.user;
      if (!user) return;
      const { exists, role } = await getProjectRole(projectType, projectId, user.id);
      if (!exists || !canEditProject(role)) return;
      socket.to(`collab:${projectType}:${projectId}`).emit('collab:patch:applied', {
        projectType, projectId, patch, fromUser: { id: user.id, nickname: user.nickname, avatarUrl: user.avatarUrl },
      });
    });

    socket.on('game:host:create', async ({ quizId, dungeonId, nodeId }, cb) => {
      try {
        const user = socket.data.user;
        if (!user) return cb?.({ error: 'Login required to host.' });
        const qRes = await getProjectRole('quiz', quizId, user.id);
        if (!qRes.exists || !canReadProject(qRes.role)) return cb?.({ error: 'Quiz access denied.' });
        const questions = safeJson(qRes.project.questions_json, []);
        if (questions.length === 0) return cb?.({ error: 'Add at least 1 question before hosting.' });

        let meta = { dungeonId: null, dungeonName: null, nodeId: null, nodeLabel: null, floorRewardPoints: 0, timeLimitOverride: 0, passPercentage: 0 };
        if (dungeonId && nodeId) {
          const dRes = await getProjectRole('dungeon', dungeonId, user.id);
          if (!dRes.exists || !canReadProject(dRes.role)) return cb?.({ error: 'Dungeon access denied.' });
          const node = safeJson(dRes.project.nodes_json, []).find((n) => n.id === nodeId);
          if (!node) return cb?.({ error: 'Dungeon floor not found.' });
          meta = { dungeonId, dungeonName: dRes.project.name, nodeId, nodeLabel: node.label, floorRewardPoints: +node.rewardPoints || 0, timeLimitOverride: +node.timeLimitOverride || 0, passPercentage: +node.passPercentage || 0 };
        }

        const pin = generatePin();
        const sessionId = crypto.randomUUID();
        await run(
          `INSERT INTO game_sessions (id, pin, host_id, quiz_id, dungeon_id, node_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'lobby', ?)`,
          [sessionId, pin, user.id, quizId, meta.dungeonId, meta.nodeId, new Date().toISOString()]
        );

        const game = {
          sessionId, pin, hostId: user.id, hostNickname: user.nickname, hostAvatarUrl: user.avatarUrl, hostSocketId: socket.id,
          quizId, quizTitle: qRes.project.title, questions, ...meta,
          phase: 'lobby', currentQuestionIndex: -1, questionStartedAt: null, questionEndsAt: null, timerHandle: null, players: new Map(),
        };
        activeGames.set(pin, game);
        socket.join(`game:${pin}`);
        socket.join(`game-host:${pin}`);
        cb?.({ ok: true, pin, lobby: getLobbySnapshot(game) });
      } catch (err) {
        cb?.({ error: err.message });
      }
    });

    socket.on('game:host:rejoin', ({ pin }, cb) => {
      const user = socket.data.user;
      const game = activeGames.get(String(pin || '').trim());
      if (!game) return cb?.({ error: 'Game session not found.' });
      if (!user || game.hostId !== user.id) return cb?.({ error: 'Host only.' });

      game.hostSocketId = socket.id;
      socket.join(`game:${game.pin}`);
      socket.join(`game-host:${game.pin}`);
      const q = game.questions[game.currentQuestionIndex];
      cb?.({
        ok: true, lobby: getLobbySnapshot(game), leaderboard: getLeaderboard(game),
        currentQuestion: q ? { ...sanitizeQuestion(q, game.currentQuestionIndex, game.questions.length, game.questionStartedAt, game.questionEndsAt, effTime(game, q)), correctOptionIds: (q.options || []).filter((o) => o.isCorrect).map((o) => o.id), acceptedAnswers: q.acceptedAnswers || [] } : null,
        submissions: q ? getHostSubmissions(game, game.currentQuestionIndex) : [],
      });
    });

    socket.on('game:validatePin', ({ pin }, cb) => {
      const game = activeGames.get(String(pin || '').trim());
      if (!game || game.phase === 'finished') return cb?.({ valid: false, error: 'Invalid or ended Game PIN.' });
      cb?.({ valid: true, pin: game.pin, quizTitle: game.quizTitle, dungeonName: game.dungeonName, nodeLabel: game.nodeLabel, hostNickname: game.hostNickname, playerCount: game.players.size, phase: game.phase });
    });

    socket.on('game:join', ({ pin, nickname, avatarId, avatarUrl, existingPlayerToken }, cb) => {
      const cleanPin = String(pin || '').trim();
      const game = activeGames.get(cleanPin);
      if (!game || game.phase === 'finished') return cb?.({ error: 'Invalid or ended Game PIN.' });
      const cleanNick = String(nickname || '').trim().slice(0, 24);
      if (cleanNick.length < 2) return cb?.({ error: 'Nickname must be at least 2 characters.' });

      const authUser = socket.data.user;
      const resolvedId = avatarId || authUser?.avatarId || 'warrior-kael';
      const resolvedUrl = avatarUrl && (/^\/(avatars|uploads)\//.test(avatarUrl)) ? avatarUrl : findAvatarById(resolvedId).url;

      let player = existingPlayerToken ? game.players.get(existingPlayerToken) : null;
      if (!player) {
        const taken = [...game.players.values()].some((p) => p.nickname.toLowerCase() === cleanNick.toLowerCase());
        const finalNick = taken ? `${cleanNick.slice(0, 20)}#${Math.floor(10 + Math.random() * 89)}` : cleanNick;
        player = { playerToken: crypto.randomUUID(), userId: authUser?.id || null, socketId: socket.id, nickname: finalNick, avatarId: resolvedId, avatarUrl: resolvedUrl, ready: true, connected: true, score: 0, correctCount: 0, streak: 0, answers: new Map() };
        game.players.set(player.playerToken, player);
      } else {
        Object.assign(player, { socketId: socket.id, connected: true, nickname: cleanNick, avatarId: resolvedId, avatarUrl: resolvedUrl });
      }

      socket.join(`game:${cleanPin}`);
      socket.data.activeGame = { pin: cleanPin, playerToken: player.playerToken };
      const lobby = getLobbySnapshot(game);
      io.to(`game:${cleanPin}`).emit('game:lobby:update', { lobby });
      const q = game.questions[game.currentQuestionIndex];
      cb?.({
        ok: true, playerToken: player.playerToken,
        player: { playerToken: player.playerToken, nickname: player.nickname, avatarId: player.avatarId, avatarUrl: player.avatarUrl, ready: player.ready, score: player.score },
        lobby,
        currentQuestion: game.phase === 'question' && q ? sanitizeQuestion(q, game.currentQuestionIndex, game.questions.length, game.questionStartedAt, game.questionEndsAt, effTime(game, q)) : null,
        alreadyAnswered: game.phase === 'question' ? player.answers.has(game.currentQuestionIndex) : false,
      });
    });

    socket.on('game:ready', ({ pin, playerToken, ready }, cb) => {
      const game = activeGames.get(String(pin || '').trim());
      const player = game?.players.get(playerToken);
      if (!player) return cb?.({ error: 'Player not found.' });
      player.ready = Boolean(ready);
      io.to(`game:${game.pin}`).emit('game:lobby:update', { lobby: getLobbySnapshot(game) });
      cb?.({ ok: true, ready: player.ready });
    });

    socket.on('game:rejoin', ({ pin, playerToken }, cb) => {
      const cleanPin = String(pin || '').trim();
      const game = activeGames.get(cleanPin);
      const player = game?.players.get(playerToken);
      if (!player) return cb?.({ error: 'Session expired.' });
      player.socketId = socket.id;
      player.connected = true;
      socket.join(`game:${cleanPin}`);
      socket.data.activeGame = { pin: cleanPin, playerToken };
      const lobby = getLobbySnapshot(game);
      io.to(`game:${cleanPin}`).emit('game:lobby:update', { lobby });
      const q = game.questions[game.currentQuestionIndex];
      cb?.({
        ok: true, lobby, leaderboard: getLeaderboard(game),
        player: { playerToken: player.playerToken, nickname: player.nickname, avatarId: player.avatarId, avatarUrl: player.avatarUrl, ready: player.ready, score: player.score },
        currentQuestion: (game.phase === 'question' || game.phase === 'reveal') && q ? sanitizeQuestion(q, game.currentQuestionIndex, game.questions.length, game.questionStartedAt, game.questionEndsAt, effTime(game, q)) : null,
        alreadyAnswered: player.answers.has(game.currentQuestionIndex),
      });
    });

    socket.on('game:host:start', async ({ pin }, cb) => {
      const game = activeGames.get(String(pin || '').trim());
      if (!game || !socket.data.user || game.hostId !== socket.data.user.id) return cb?.({ error: 'Host only.' });
      if (game.phase !== 'lobby') return cb?.({ error: 'Already started.' });
      await run('UPDATE game_sessions SET status = ? WHERE id = ?', ['active', game.sessionId]);
      startQuestion(game.pin, 0);
      cb?.({ ok: true });
    });

    socket.on('game:answer', ({ pin, playerToken, choiceId, textAnswer }, cb) => {
      const game = activeGames.get(String(pin || '').trim());
      if (!game || game.phase !== 'question') return cb?.({ error: 'Not accepting answers.' });
      const player = game.players.get(playerToken);
      const qIndex = game.currentQuestionIndex;
      if (!player || player.answers.has(qIndex)) return cb?.({ error: 'Duplicate or invalid submission.' });

      const q = game.questions[qIndex];
      let isCorrect = false;
      if (q.type === 'type_answer') {
        const clean = String(textAnswer || '').trim().toLowerCase();
        const valid = [...(q.acceptedAnswers || []), ...(q.options || []).filter((o) => o.isCorrect).map((o) => o.text)].map((s) => String(s).trim().toLowerCase());
        isCorrect = Boolean(clean && valid.includes(clean));
      } else {
        isCorrect = Boolean((q.options || []).find((o) => o.id === choiceId)?.isCorrect);
      }

      const now = Date.now();
      const ratio = Math.min(1, Math.max(0, game.questionEndsAt - now) / Math.max(1000, game.questionEndsAt - game.questionStartedAt));
      const pts = isCorrect ? Math.round(Number(q.points ?? 1000) * (0.5 + 0.5 * ratio)) : 0;
      if (isCorrect) { player.score += pts; player.correctCount += 1; player.streak += 1; } else { player.streak = 0; }
      player.answers.set(qIndex, { choiceId: choiceId || null, textAnswer: textAnswer ? String(textAnswer).slice(0, 200) : null, isCorrect, pointsEarned: pts });

      const subs = getHostSubmissions(game, qIndex);
      const connected = [...game.players.values()].filter((p) => p.connected);
      io.to(`game-host:${game.pin}`).emit('game:host:answerProgress', { questionIndex: qIndex, answeredCount: subs.filter((s) => s.answered).length, totalPlayers: game.players.size, submissions: subs });
      cb?.({ ok: true, accepted: true });
      if (connected.length > 0 && connected.every((p) => p.answers.has(qIndex))) setTimeout(() => revealQuestion(game.pin), 450);
    });

    socket.on('game:host:reveal', ({ pin }, cb) => {
      const g = activeGames.get(String(pin || '').trim());
      if (!g || g.hostId !== socket.data.user?.id) return cb?.({ error: 'Host only.' });
      revealQuestion(g.pin);
      cb?.({ ok: true });
    });

    socket.on('game:host:next', async ({ pin }, cb) => {
      const g = activeGames.get(String(pin || '').trim());
      if (!g || g.hostId !== socket.data.user?.id) return cb?.({ error: 'Host only.' });
      if (g.currentQuestionIndex + 1 < g.questions.length) startQuestion(g.pin, g.currentQuestionIndex + 1);
      else await finishGame(g.pin);
      cb?.({ ok: true });
    });

    socket.on('game:host:end', async ({ pin }, cb) => {
      const g = activeGames.get(String(pin || '').trim());
      if (!g || g.hostId !== socket.data.user?.id) return cb?.({ error: 'Host only.' });
      await finishGame(g.pin);
      cb?.({ ok: true });
    });

    socket.on('disconnect', () => {
      for (const [roomKey, map] of collabPresence.entries()) {
        if (map.delete(socket.id)) emitPresence(io, roomKey);
      }
      const active = socket.data.activeGame;
      const game = active && activeGames.get(active.pin);
      const p = game?.players.get(active.playerToken);
      if (p && p.socketId === socket.id) {
        p.connected = false;
        io.to(`game:${active.pin}`).emit('game:lobby:update', { lobby: getLobbySnapshot(game) });
      }
    });
  });
}
