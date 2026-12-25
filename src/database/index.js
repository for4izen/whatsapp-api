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
      rateLimitPerMinute INTEGER NOT NULL DEFAULT 60,
      rateLimitPerHour INTEGER NOT NULL DEFAULT 1000,
      rateLimitPerDay INTEGER NOT NULL DEFAULT 5000,
      rateLimitPerWeek INTEGER NOT NULL DEFAULT 25000,
      lastUsedAt TEXT,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    )
  `)

  db.run(`
    CREATE TABLE IF NOT EXISTS instance_usage_daily (
      sessionId TEXT NOT NULL,
      ownerKeyId INTEGER,
      date TEXT NOT NULL,
      totalRequests INTEGER NOT NULL DEFAULT 0,
      messagesSent INTEGER NOT NULL DEFAULT 0,
      messagesReceived INTEGER NOT NULL DEFAULT 0,
      rateLimitedCount INTEGER NOT NULL DEFAULT 0,
      lastRequestAt TEXT,
      PRIMARY KEY (sessionId, date)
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

  // Migrações graduais para bancos existentes
  db.run('ALTER TABLE sessions ADD COLUMN ownerKeyId INTEGER REFERENCES api_keys(id) ON DELETE SET NULL;', () => {})
  db.run('ALTER TABLE api_keys ADD COLUMN rateLimitPerMinute INTEGER NOT NULL DEFAULT 60;', () => {})
  db.run('ALTER TABLE api_keys ADD COLUMN rateLimitPerHour INTEGER NOT NULL DEFAULT 1000;', () => {})
  db.run('ALTER TABLE api_keys ADD COLUMN rateLimitPerDay INTEGER NOT NULL DEFAULT 5000;', () => {})
  db.run('ALTER TABLE api_keys ADD COLUMN rateLimitPerWeek INTEGER NOT NULL DEFAULT 25000;', () => {})

  db.run('CREATE INDEX IF NOT EXISTS idx_api_keys_keyHash ON api_keys(keyHash);')
  db.run('CREATE INDEX IF NOT EXISTS idx_api_keys_status ON api_keys(status);')
  db.run('CREATE INDEX IF NOT EXISTS idx_sessions_ownerKeyId ON sessions(ownerKeyId);')
  db.run('CREATE INDEX IF NOT EXISTS idx_usage_daily_owner_date ON instance_usage_daily(ownerKeyId, date);')
  db.run('CREATE INDEX IF NOT EXISTS idx_user_states_session ON user_states(sessionId);')
  db.run('CREATE INDEX IF NOT EXISTS idx_session_logs_session ON session_logs(sessionId);')
})

module.exports = {
  db,
  query,
  get,
  run
}
