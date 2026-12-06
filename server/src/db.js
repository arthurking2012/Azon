import fs from 'fs';
import path from 'path';
import { AsyncLocalStorage } from 'async_hooks';
import initSqlJs from 'sql.js';
import pg from 'pg';
import { DATABASE_URL, DB_PATH } from './config.js';

const { Pool } = pg;
const txStorage = new AsyncLocalStorage();

let usePostgres = false;
let pool = null;
let SQL = null;
let sqliteDb = null;
let saveQueued = false;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  avatar_id TEXT NOT NULL DEFAULT 'warrior-kael',
  avatar_url TEXT NOT NULL DEFAULT '/avatars/warrior-kael.jpg',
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

CREATE TABLE IF NOT EXISTS uploaded_files (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  data_base64 TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_nickname_lower ON users(LOWER(nickname));
CREATE INDEX IF NOT EXISTS idx_quizzes_owner ON quizzes(owner_id);
CREATE INDEX IF NOT EXISTS idx_dungeons_owner ON dungeons(owner_id);
CREATE INDEX IF NOT EXISTS idx_collab_user ON collaborators(user_id);
CREATE INDEX IF NOT EXISTS idx_collab_proj ON collaborators(project_type, project_id);
CREATE INDEX IF NOT EXISTS idx_invite_token ON invite_links(token);
CREATE INDEX IF NOT EXISTS idx_progress_user_dungeon ON user_floor_progress(user_id, dungeon_id);
CREATE INDEX IF NOT EXISTS idx_history_part_user ON game_history_participants(user_id);
`;

function toPgSql(sql) {
  let idx = 0;
  let inSingle = false;
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingle = !inSingle;
      out += ch;
    } else if (ch === '?' && !inSingle) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

export async function initDb() {
  if (pool || sqliteDb) return;

  if (DATABASE_URL) {
    usePostgres = true;
    pool = new Pool({
      connectionString: DATABASE_URL,
      ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
    });
    await pool.query(SCHEMA_SQL);
    console.log('AZONS database initialized: PostgreSQL');
    return;
  }

  SQL = await initSqlJs();
  sqliteDb = fs.existsSync(DB_PATH)
    ? new SQL.Database(fs.readFileSync(DB_PATH))
    : new SQL.Database();
  sqliteDb.run('PRAGMA foreign_keys = ON;');
  sqliteDb.run(SCHEMA_SQL);
  persistNow();
  console.log('AZONS database initialized: local SQLite');
}

export function isUsingPostgres() {
  return usePostgres;
}

export function persistNow() {
  if (!sqliteDb) return;
  const buffer = Buffer.from(sqliteDb.export());
  const tmpPath = `${DB_PATH}.tmp`;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(tmpPath, buffer);
  fs.renameSync(tmpPath, DB_PATH);
}

function schedulePersist() {
  if (!sqliteDb || saveQueued) return;
  saveQueued = true;
  setImmediate(() => {
    saveQueued = false;
    persistNow();
  });
}

export async function queryAll(sql, params = []) {
  if (usePostgres) {
    const client = txStorage.getStore() || pool;
    const res = await client.query(toPgSql(sql), params);
    return res.rows;
  }
  const stmt = sqliteDb.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

export async function queryOne(sql, params = []) {
  const rows = await queryAll(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

export async function run(sql, params = []) {
  if (usePostgres) {
    const client = txStorage.getStore() || pool;
    await client.query(toPgSql(sql), params);
    return;
  }
  const stmt = sqliteDb.prepare(sql);
  stmt.bind(params);
  stmt.step();
  stmt.free();
  if (!txStorage.getStore()) schedulePersist();
}

export async function withTransaction(fn) {
  if (usePostgres) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await txStorage.run(client, fn);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  sqliteDb.run('BEGIN TRANSACTION;');
  try {
    const result = await txStorage.run({ sqliteTx: true }, fn);
    sqliteDb.run('COMMIT;');
    persistNow();
    return result;
  } catch (err) {
    try {
      sqliteDb.run('ROLLBACK;');
    } catch {
      // ignore
    }
    throw err;
  }
}
