import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";

function resolveDataDir() {
  const fromEnv = process.env.EZ2READ_DATA_DIR?.trim();
  return fromEnv ? path.resolve(fromEnv) : path.join(process.cwd(), "data");
}

const DATA_DIR = resolveDataDir();
const DB_PATH = path.join(DATA_DIR, "ez2read.sqlite");

let db: DatabaseSync | null = null;

function init(database: DatabaseSync) {
  database.exec("PRAGMA journal_mode = WAL;");
  database.exec("PRAGMA foreign_keys = ON;");
  database.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source TEXT NOT NULL,
      low_confidence INTEGER NOT NULL DEFAULT 0,
      scroll_top INTEGER NOT NULL DEFAULT 0,
      pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS blocks (
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      block_id TEXT NOT NULL,
      ordinal INTEGER NOT NULL,
      type TEXT NOT NULL,
      text TEXT NOT NULL,
      page INTEGER,
      PRIMARY KEY (document_id, block_id)
    );
    CREATE TABLE IF NOT EXISTS block_links (
      document_id TEXT NOT NULL,
      block_id TEXT NOT NULL,
      start INTEGER NOT NULL,
      end INTEGER NOT NULL,
      href TEXT NOT NULL,
      PRIMARY KEY (document_id, block_id, start, end)
    );
    CREATE TABLE IF NOT EXISTS analyses (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL UNIQUE REFERENCES documents(id) ON DELETE CASCADE,
      summary TEXT NOT NULL,
      key_points TEXT NOT NULL,
      outline TEXT NOT NULL,
      glossary TEXT NOT NULL,
      questions TEXT NOT NULL,
      dropped INTEGER NOT NULL DEFAULT 0,
      coverage TEXT NOT NULL,
      model TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS highlights (
      id TEXT PRIMARY KEY,
      analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
      block_id TEXT NOT NULL,
      start INTEGER NOT NULL,
      end INTEGER NOT NULL,
      quote TEXT NOT NULL,
      category TEXT NOT NULL,
      reason TEXT NOT NULL,
      ordinal INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      block_id TEXT NOT NULL,
      quote TEXT NOT NULL,
      start INTEGER NOT NULL,
      end INTEGER NOT NULL,
      content TEXT NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS marks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      block_id TEXT NOT NULL,
      quote TEXT NOT NULL,
      start INTEGER NOT NULL,
      end INTEGER NOT NULL,
      color TEXT,
      font_size INTEGER,
      font_weight INTEGER,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      base_url TEXT NOT NULL DEFAULT '',
      api_key TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      summary_language TEXT NOT NULL DEFAULT 'follow',
      context_tokens INTEGER NOT NULL DEFAULT 32000,
      font_size INTEGER NOT NULL DEFAULT 18,
      reader_width TEXT NOT NULL DEFAULT 'medium',
      theme TEXT NOT NULL DEFAULT 'light',
      ui_language TEXT NOT NULL DEFAULT 'zh-Hant'
    );
    INSERT OR IGNORE INTO settings (id) VALUES (1);
    CREATE TABLE IF NOT EXISTS files (
      document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
      relative_path TEXT NOT NULL,
      original_name TEXT NOT NULL
    );
  `);
    addColumn(database, "ALTER TABLE documents ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0");
    addColumn(database, "ALTER TABLE documents ADD COLUMN reader_json TEXT");
  addColumn(database, "ALTER TABLE notes ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0");
  addColumn(database, "ALTER TABLE settings ADD COLUMN ui_language TEXT NOT NULL DEFAULT 'zh-Hant'");
}

function addColumn(database: DatabaseSync, sql: string) {
  try {
    database.exec(sql);
  } catch {
    // Column already exists on databases created before this field.
  }
}

export function getDb(): DatabaseSync {
  if (!db) {
    mkdirSync(DATA_DIR, { recursive: true });
    db = new DatabaseSync(DB_PATH);
    init(db);
  }
  return db;
}

export function dataDir() {
  mkdirSync(DATA_DIR, { recursive: true });
  return DATA_DIR;
}
