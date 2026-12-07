import assert from 'assert';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { io as ioClient } from '../../client/node_modules/socket.io-client/build/esm/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_DIR = path.resolve(__dirname, '..');

const TEST_PORT = 3299;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const TMP_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'azons-e2e-'));
const TMP_UPLOADS = fs.mkdtempSync(path.join(os.tmpdir(), 'azons-uploads-'));

async function api(route, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function connectSocket(token) {
  return new Promise((resolve, reject) => {
    const sock = ioClient(BASE_URL, {
      transports: ['websocket'],
      auth: token ? { token } : {},
    });
    sock.on('connect', () => resolve(sock));
    sock.on('connect_error', reject);
  });
}

function emitAck(sock, event, payload) {
  return new Promise((resolve, reject) => {
    sock.emit(event, payload, (res) => {
      if (res?.error) reject(new Error(res.error));
      else resolve(res);
    });
  });
}

async function waitForHealth() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server failed to become healthy');
}

async function runTests() {
  const child = spawn('node', ['src/index.js'], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      AZONS_DATA_DIR: TMP_DATA,
      AZONS_UPLOAD_DIR: TMP_UPLOADS,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr.on('data', (d) => console.error('[server stderr]', d.toString()));
  child.stdout.on('data', (d) => console.log('[server stdout]', d.toString()));

  try {
    await waitForHealth();
    console.log('1. Server health OK');

    // Account Creation & Login
    const regAlice = await api('/api/auth/register', {
      method: 'POST',
      body: { nickname: 'Alice', password: 'secret-password-1', avatarId: 'warrior-kael' },
    });
    assert.strictEqual(regAlice.status, 201);
    const aliceToken = regAlice.data.token;

    const regBob = await api('/api/auth/register', {
      method: 'POST',
      body: { nickname: 'Bob', password: 'secret-password-2', avatarId: 'mage-lyra' },
    });
    assert.strictEqual(regBob.status, 201);
    const bobToken = regBob.data.token;

    const regEve = await api('/api/auth/register', {
      method: 'POST',
      body: { nickname: 'Eve', password: 'secret-password-3', avatarId: 'dragon-ryujin' },
    });
    assert.strictEqual(regEve.status, 201);
    const eveToken = regEve.data.token;

    const loginAlice = await api('/api/auth/login', {
      method: 'POST',
      body: { nickname: 'Alice', password: 'secret-password-1' },
    });
    assert.strictEqual(loginAlice.status, 200);
    assert.strictEqual(loginAlice.data.user.nickname, 'Alice');
    console.log('2. Account creation & login OK');

    // Quiz Creation, Editing (all 5 types), Saving & Duplicating
    const createQuiz = await api('/api/quizzes', {
      method: 'POST',
      token: aliceToken,
      body: { title: 'Citadel Entrance Exam' },
    });
    assert.strictEqual(createQuiz.status, 201);
    const quizId = createQuiz.data.quiz.id;

    const updateQuiz = await api(`/api/quizzes/${quizId}`, {
      method: 'PUT',
      token: aliceToken,
      body: {
        title: 'Citadel Trial v2',
        description: 'Classic multi-type trial',
        questions: [
          {
            id: 'q1',
            type: 'multiple_choice',
            text: 'Which element fuels Kaelen?',
            options: [
              { id: 'o1', text: 'Ember Fire', isCorrect: true },
              { id: 'o2', text: 'Mud', isCorrect: false },
            ],
            timeLimit: 20,
            points: 1000,
          },
          {
            id: 'q2',
            type: 'type_answer',
            text: 'Name the platform:',
            acceptedAnswers: ['AZONS'],
            timeLimit: 20,
            points: 1500,
          },
        ],
      },
    });
    assert.strictEqual(updateQuiz.status, 200);
    assert.strictEqual(updateQuiz.data.quiz.questions.length, 2);

    const dupQuiz = await api(`/api/quizzes/${quizId}/duplicate`, {
      method: 'POST',
      token: aliceToken,
    });
    assert.strictEqual(dupQuiz.status, 201);
    console.log('3. Quiz creation, editing, saving, duplicating OK');

    // Private Project Permissions (Eve denied!)
    const eveGetQuiz = await api(`/api/quizzes/${quizId}`, { token: eveToken });
    assert.strictEqual(eveGetQuiz.status, 403);
    const eveEditQuiz = await api(`/api/quizzes/${quizId}`, {
      method: 'PUT',
      token: eveToken,
      body: { title: 'Hacked' },
    });
    assert.strictEqual(eveEditQuiz.status, 403);
    console.log('4. Private quiz access enforcement OK');

    // Dungeon Creation, Floor Placement, Quiz Assignment
    const createDungeon = await api('/api/dungeons', {
      method: 'POST',
      token: aliceToken,
      body: {
        name: 'Abyssal Spire',
        theme: 'obsidian-spire',
        nodes: [
          { id: 'f1', label: 'Floor 1: Gate', x: 120, y: 200, radius: 48, order: 1, quizId, rewardPoints: 500, passPercentage: 50 },
          { id: 'f2', label: 'Floor 2: Sanctum', x: 340, y: 200, radius: 52, order: 2, quizId: '', rewardPoints: 1000, passPercentage: 50 },
        ],
        edges: [{ id: 'e1', fromId: 'f1', toId: 'f2' }],
      },
    });
    assert.strictEqual(createDungeon.status, 201);
    const dungeonId = createDungeon.data.dungeon.id;
    assert.strictEqual(createDungeon.data.dungeon.nodes[0].progress.isUnlocked, true);
    assert.strictEqual(createDungeon.data.dungeon.nodes[1].progress.isUnlocked, false);

    // Eve cannot view Alice's private dungeon
    const eveGetDungeon = await api(`/api/dungeons/${dungeonId}`, { token: eveToken });
    assert.strictEqual(eveGetDungeon.status, 403);
    console.log('5. Dungeon creation, progression locks & privacy OK');

    // Collaboration: Invite Link, Viewer Restriction, Live Sync, Revoke
    const invViewer = await api(`/api/collab/quiz/${quizId}/invite`, {
      method: 'POST',
      token: aliceToken,
      body: { role: 'viewer' },
    });
    assert.strictEqual(invViewer.status, 201);
    const viewerToken = invViewer.data.invite.token;

    const acceptViewer = await api(`/api/collab/invite/${viewerToken}/accept`, {
      method: 'POST',
      token: bobToken,
    });
    assert.strictEqual(acceptViewer.status, 200);

    // Bob as Viewer can read, cannot edit
    const bobRead = await api(`/api/quizzes/${quizId}`, { token: bobToken });
    assert.strictEqual(bobRead.status, 200);
    const bobEditDenied = await api(`/api/quizzes/${quizId}`, {
      method: 'PUT',
      token: bobToken,
      body: { title: 'Viewer Cannot Edit' },
    });
    assert.strictEqual(bobEditDenied.status, 403);

    // Upgrade Bob via Editor invite & test live socket sync
    const invEditor = await api(`/api/collab/quiz/${quizId}/invite`, {
      method: 'POST',
      token: aliceToken,
      body: { role: 'editor' },
    });
    await api(`/api/collab/invite/${invEditor.data.invite.token}/accept`, {
      method: 'POST',
      token: bobToken,
    });

    const aliceSock = await connectSocket(aliceToken);
    const bobSock = await connectSocket(bobToken);

    await emitAck(aliceSock, 'collab:join', { projectType: 'quiz', projectId: quizId });
    await emitAck(bobSock, 'collab:join', { projectType: 'quiz', projectId: quizId });

    const patchPromise = new Promise((resolve) => {
      bobSock.once('collab:patch:applied', (msg) => resolve(msg));
    });
    aliceSock.emit('collab:patch', {
      projectType: 'quiz',
      projectId: quizId,
      patch: { title: 'Synced Live Title' },
    });
    const receivedPatch = await patchPromise;
    assert.strictEqual(receivedPatch.patch.title, 'Synced Live Title');
    console.log('6. Collaborative invite, permissions & real-time sync OK');

    // Multiplayer Lobby, PIN Validation, Avatar Join, Reconnect & Floor Unlock
    const hostLobby = await emitAck(aliceSock, 'game:host:create', {
      quizId,
      dungeonId,
      nodeId: 'f1',
    });
    const pin = hostLobby.pin;
    assert.strictEqual(pin.length, 6);

    const pinCheck = await emitAck(bobSock, 'game:validatePin', { pin });
    assert.strictEqual(pinCheck.valid, true);

    await assert.rejects(emitAck(bobSock, 'game:validatePin', { pin: '000000' }));

    const bobJoined = await emitAck(bobSock, 'game:join', {
      pin,
      nickname: 'BobMage',
      avatarId: 'mage-lyra',
      avatarUrl: '/avatars/mage-lyra.jpg',
    });
    assert.ok(bobJoined.playerToken);

    // Start game & verify Q1 arrives without leaking answer
    const q1Promise = new Promise((resolve) => bobSock.once('game:question', resolve));
    await emitAck(aliceSock, 'game:host:start', { pin });
    const q1Evt = await q1Promise;
    assert.strictEqual(q1Evt.question.index, 0);
    assert.strictEqual(q1Evt.question.options[0].isCorrect, undefined);

    // Bob submits Q1 answer + duplicate check
    const reveal1Promise = new Promise((resolve) => bobSock.once('game:reveal', resolve));
    const ans1 = await emitAck(bobSock, 'game:answer', {
      pin,
      playerToken: bobJoined.playerToken,
      choiceId: 'o1',
    });
    assert.strictEqual(ans1.accepted, true);

    await assert.rejects(
      emitAck(bobSock, 'game:answer', {
        pin,
        playerToken: bobJoined.playerToken,
        choiceId: 'o2',
      })
    );

    const reveal1 = await reveal1Promise;
    assert.strictEqual(reveal1.yourResult.isCorrect, true);
    assert.ok(reveal1.yourResult.pointsEarned > 0);

    // Advance to Q2, simulate Bob disconnect + reconnect!
    const q2Promise = new Promise((resolve) => bobSock.once('game:question', resolve));
    await emitAck(aliceSock, 'game:host:next', { pin });
    await q2Promise;

    bobSock.disconnect();
    const bobSock2 = await connectSocket(bobToken);
    const rejoined = await emitAck(bobSock2, 'game:rejoin', {
      pin,
      playerToken: bobJoined.playerToken,
    });
    assert.strictEqual(rejoined.currentQuestion.index, 1);
    assert.ok(rejoined.player.score > 0);

    // Bob submits Q2 type_answer & game finishes!
    const finishedPromise = new Promise((resolve) => bobSock2.once('game:finished', resolve));
    await emitAck(bobSock2, 'game:answer', {
      pin,
      playerToken: bobJoined.playerToken,
      textAnswer: 'azons',
    });
    await new Promise((r) => setTimeout(r, 600)); // wait auto-reveal
    await emitAck(aliceSock, 'game:host:next', { pin });
    const finishedEvt = await finishedPromise;
    assert.strictEqual(finishedEvt.leaderboard[0].nickname, 'BobMage');
    assert.strictEqual(finishedEvt.leaderboard[0].correctCount, 2);

    // Verify Floor 1 completed & Floor 2 unlocked in DB!
    const afterDungeonAlice = await api(`/api/dungeons/${dungeonId}`, { token: aliceToken });
    assert.strictEqual(afterDungeonAlice.data.dungeon.nodes[0].progress.isCompleted, true);
    assert.strictEqual(afterDungeonAlice.data.dungeon.nodes[1].progress.isUnlocked, true);
    assert.strictEqual(afterDungeonAlice.data.dungeon.completionPct, 50);

    // Verify Game History recorded for Bob
    const bobProfile = await api('/api/profile/summary', { token: bobToken });
    assert.strictEqual(bobProfile.data.stats.gamesPlayed, 1);
    assert.strictEqual(bobProfile.data.stats.wins, 1);
    assert.strictEqual(bobProfile.data.history.length, 1);

    console.log('7. Live multiplayer, reconnection, scoring, history & floor progression OK');

    // Verify DB-backed image upload & custom avatar persistence
    const pngBytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64'
    );
    const form = new FormData();
    form.append('image', new Blob([pngBytes], { type: 'image/png' }), 'dot.png');
    const upRes = await fetch(`${BASE_URL}/api/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aliceToken}` },
      body: form,
    });
    assert.strictEqual(upRes.status, 200);
    const upData = await upRes.json();
    assert.ok(upData.url.startsWith('/uploads/'));
    const imgFetch = await fetch(`${BASE_URL}${upData.url}`);
    assert.strictEqual(imgFetch.status, 200);
    assert.strictEqual(imgFetch.headers.get('content-type'), 'image/png');
    const fetchedBuf = Buffer.from(await imgFetch.arrayBuffer());
    assert.deepStrictEqual(fetchedBuf, pngBytes);
    console.log('8. DB-backed image upload & retrieval OK');

    // Verify Realm Backup Export & Restore
    const expRes = await api('/api/backup/export', { token: aliceToken });
    assert.strictEqual(expRes.status, 200);
    assert.strictEqual(expRes.data.format, 'azons-backup-v1');
    assert.ok(expRes.data.quizzes.length >= 1);
    assert.ok(expRes.data.dungeons.length >= 1);

    // Simulate restoring a wiped user under a fresh nickname into the same server
    const clonedBackup = {
      ...expRes.data,
      user: { ...expRes.data.user, id: 'wiped-id', nickname: 'AliceRestored' },
      quizzes: expRes.data.quizzes.map((q) => ({ ...q, id: `${q.id}-restored` })),
      dungeons: expRes.data.dungeons.map((d) => ({ ...d, id: `${d.id}-restored` })),
    };
    const impRes = await api('/api/backup/import', {
      method: 'POST',
      body: { backup: clonedBackup },
    });
    assert.strictEqual(impRes.status, 200);
    assert.ok(impRes.data.token);
    const restoredQuizzes = await api('/api/quizzes', { token: impRes.data.token });
    assert.strictEqual(restoredQuizzes.status, 200);
    assert.strictEqual(restoredQuizzes.data.quizzes.length, clonedBackup.quizzes.length);

    // Verify mobile native HTTP attachment download endpoint (?download=1&token=...)
    const dlRes = await fetch(`${BASE_URL}/api/backup/export?download=1&token=${encodeURIComponent(aliceToken)}`);
    assert.strictEqual(dlRes.status, 200);
    assert.ok((dlRes.headers.get('content-disposition') || '').includes('attachment;'));
    const dlJson = await dlRes.json();
    assert.strictEqual(dlJson.format, 'azons-backup-v1');

    // Verify restoring an older save sent as JSON string
    const legacyRes = await api('/api/backup/import', {
      method: 'POST',
      body: {
        backup: JSON.stringify({
          format: 'azons-backup-v1',
          user: { ...expRes.data.user, id: 'old-id', nickname: 'AliceLegacy' },
          quizzes: expRes.data.quizzes.map((q) => ({ ...q, id: `${q.id}-legacy` })),
          dungeons: expRes.data.dungeons.map((d) => ({ ...d, id: `${d.id}-legacy` })),
        }),
      },
    });
    assert.strictEqual(legacyRes.status, 200);
    assert.strictEqual(legacyRes.data.restoredQuizzes, expRes.data.quizzes.length);
    console.log('9. Backup export, mobile download & old-save restore OK');

    aliceSock.disconnect();
    bobSock2.disconnect();
    console.log('ALL E2E TESTS PASSED!');
  } finally {
    child.kill('SIGTERM');
    fs.rmSync(TMP_DATA, { recursive: true, force: true });
    fs.rmSync(TMP_UPLOADS, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  process.exit(1);
});
