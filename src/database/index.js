const sqlite3 = require('sqlite3').verbose()
const path = require('path')
const fs = require('fs')

const DB_PATH = path.join(__dirname, '../../data/database.sqlite')
const DATA_DIR = path.dirname(DB_PATH)

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true })
}

const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('[Database] Erro ao conectar ao SQLite:', err.message)
  }
})

// Funções utilitárias com Promises para queries limpas e assíncronas
const query = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err)
      else resolve(rows)
    })
  })
}

const get = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err)
      else resolve(row)
    })
  })
}

const run = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err)
      else resolve({ lastID: this.lastID, changes: this.changes })
    })
  })
}

// Inicialização síncrona/serializada das tabelas
db.serialize(() => {
  db.run('PRAGMA journal_mode = WAL;')
  db.run('PRAGMA foreign_keys = ON;')

  db.run(`
    CREATE TABLE IF NOT EXISTS api_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      keyHash TEXT NOT NULL UNIQUE,
      keyPrefix TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
      maxInstances INTEGER NOT NULL DEFAULT 1,
      lastUsedAt TEXT,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    )
  `)

  db.run(`
    CREATE TABLE IF NOT EXISTS typebot_flows (
      sessionId TEXT PRIMARY KEY,
      flowData TEXT NOT NULL,
      updatedAt TEXT
    )
  `)

  db.run(`
    CREATE TABLE IF NOT EXISTS user_states (
      stateKey TEXT PRIMARY KEY,
      sessionId TEXT NOT NULL,
      chatId TEXT NOT NULL,
      stateData TEXT NOT NULL,
      updatedAt TEXT
    )
  `)

  db.run(`
    CREATE TABLE IF NOT EXISTS session_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sessionId TEXT NOT NULL,
      logEntry TEXT NOT NULL,
      createdAt TEXT
    )
  `)

  // Tabela de instâncias / sessões com metadados, webhook individual e dono (ownerKeyId)
  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      sessionId TEXT PRIMARY KEY,
      name TEXT,
      phone TEXT,
      tag TEXT,
      webhook TEXT,
      status TEXT DEFAULT 'DISCONNECTED',
      ownerKeyId INTEGER REFERENCES api_keys(id) ON DELETE SET NULL,
      createdAt TEXT,
      updatedAt TEXT
    )
  `)

  // Migração gradual para bancos existentes sem ownerKeyId
  db.run('ALTER TABLE sessions ADD COLUMN ownerKeyId INTEGER REFERENCES api_keys(id) ON DELETE SET NULL;', () => {})

  db.run('CREATE INDEX IF NOT EXISTS idx_api_keys_keyHash ON api_keys(keyHash);')
  db.run('CREATE INDEX IF NOT EXISTS idx_api_keys_status ON api_keys(status);')
  db.run('CREATE INDEX IF NOT EXISTS idx_sessions_ownerKeyId ON sessions(ownerKeyId);')
  db.run('CREATE INDEX IF NOT EXISTS idx_user_states_session ON user_states(sessionId);')
  db.run('CREATE INDEX IF NOT EXISTS idx_session_logs_session ON session_logs(sessionId);')
})

module.exports = {
  db,
  query,
  get,
  run
}
