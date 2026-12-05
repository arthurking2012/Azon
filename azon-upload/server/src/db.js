import fs from 'fs';
import path from 'path';
import initSqlJs from 'sql.js';
import { DB_PATH } from './config.js';

let SQL = null;
let db = null;
let saveQueued = false;

export async function initDb() {
  if (db) return db;
  SQL = await initSqlJs();
  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  db.run('PRAGMA foreign_keys = ON;');
  createSchema(db);
  persistNow();
  return db;
}

function createSchema(database) {
  database.run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      nickname TEXT UNIQUE COLLATE NOCASE NOT NULL,
      password_hash TEXT NOT NULL,
      avatar_id TEXT NOT NULL DEFAULT 'warrior-kael',
      avatar_url TEXT NOT NULL DEFAULT '/avatars/warrior-kael.png',
      bio TEXT NOT NULL DEFAULT '',
      total_points INTEGER NOT NULL DEFAULT 0,
      games_played INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0,
      floors_completed INTEGER NOT NULL DEFAULT 0,
      settings_json TEXT NOT NULL DEFAULT '{"sound":true,"animations":true,"compactMode":false}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quizzes (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      theme TEXT NOT NULL DEFAULT 'obsidian',
      questions_json TEXT NOT NULL DEFAULT '[]',
      is_private INTEGER NOT NULL DEFAULT 1,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dungeons (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      theme TEXT NOT NULL DEFAULT 'obsidian-spire',
      nodes_json TEXT NOT NULL DEFAULT '[]',
      edges_json TEXT NOT NULL DEFAULT '[]',
      viewport_json TEXT NOT NULL DEFAULT '{"x":0,"y":0,"zoom":1}',
      is_private INTEGER NOT NULL DEFAULT 1,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_floor_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      dungeon_id TEXT NOT NULL REFERENCES dungeons(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'unlocked',
      best_score INTEGER NOT NULL DEFAULT 0,
      best_accuracy INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT,
      UNIQUE(user_id, dungeon_id, node_id)
    );

    CREATE TABLE IF NOT EXISTS collaborators (
      id TEXT PRIMARY KEY,
      project_type TEXT NOT NULL,
      project_id TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      added_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      UNIQUE(project_type, project_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS invite_links (
      id TEXT PRIMARY KEY,
      token TEXT UNIQUE NOT NULL,
      project_type TEXT NOT NULL,
      project_id TEXT NOT NULL,
      role TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_sessions (
      id TEXT PRIMARY KEY,
      pin TEXT UNIQUE NOT NULL,
      host_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      quiz_id TEXT NOT NULL,
      dungeon_id TEXT,
      node_id TEXT,
      status TEXT NOT NULL DEFAULT 'lobby',
      created_at TEXT NOT NULL,
      ended_at TEXT
    );

    CREATE TABLE IF NOT EXISTS game_history (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      pin TEXT NOT NULL,
      quiz_id TEXT NOT NULL,
      quiz_title TEXT NOT NULL,
      dungeon_id TEXT,
      dungeon_name TEXT,
      node_id TEXT,
      node_label TEXT,
      host_id TEXT NOT NULL,
      host_nickname TEXT NOT NULL,
      players_json TEXT NOT NULL,
      questions_summary_json TEXT NOT NULL,
      played_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_history_participants (
      id TEXT PRIMARY KEY,
      history_id TEXT NOT NULL REFERENCES game_history(id) ON DELETE CASCADE,
      user_id TEXT,
      nickname TEXT NOT NULL,
      avatar_url TEXT NOT NULL,
      score INTEGER NOT NULL,
      rank INTEGER NOT NULL,
      correct_count INTEGER NOT NULL,
      total_questions INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_quizzes_owner ON quizzes(owner_id);
    CREATE INDEX IF NOT EXISTS idx_dungeons_owner ON dungeons(owner_id);
    CREATE INDEX IF NOT EXISTS idx_collab_user ON collaborators(user_id);
    CREATE INDEX IF NOT EXISTS idx_collab_proj ON collaborators(project_type, project_id);
    CREATE INDEX IF NOT EXISTS idx_invite_token ON invite_links(token);
    CREATE INDEX IF NOT EXISTS idx_progress_user_dungeon ON user_floor_progress(user_id, dungeon_id);
    CREATE INDEX IF NOT EXISTS idx_history_part_user ON game_history_participants(user_id);
  `);
}

export function persistNow() {
  if (!db) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  const tmpPath = `${DB_PATH}.tmp`;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(tmpPath, buffer);
  fs.renameSync(tmpPath, DB_PATH);
}

export function schedulePersist() {
  if (saveQueued) return;
  saveQueued = true;
  setImmediate(() => {
    saveQueued = false;
    persistNow();
  });
}

export function queryAll(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

export function queryOne(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

export function run(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  stmt.step();
  stmt.free();
  schedulePersist();
}

export function withTransaction(fn) {
  db.run('BEGIN TRANSACTION;');
  try {
    const result = fn();
    db.run('COMMIT;');
    persistNow();
    return result;
  } catch (err) {
    try {
      db.run('ROLLBACK;');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}
