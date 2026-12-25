const crypto = require('crypto')
const { query, get, run } = require('./index')

const API_KEY_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  REVOKED: 'REVOKED'
})

const VALID_STATUSES = Object.values(API_KEY_STATUS)

function hashApiKey(plainKey) {
  return crypto.createHash('sha256').update(String(plainKey)).digest('hex')
}

function generateRawApiKey() {
  const token = crypto.randomBytes(24).toString('hex')
  const plainKey = `wa_live_${token}`
  const keyHash = hashApiKey(plainKey)
  const keyPrefix = `${plainKey.slice(0, 14)}...`
  return { plainKey, keyHash, keyPrefix }
}

const DEFAULT_RATE_LIMITS = Object.freeze({
  rateLimitPerMinute: 60,
  rateLimitPerHour: 1000,
  rateLimitPerDay: 5000,
  rateLimitPerWeek: 25000
})

function parseLimit(val, fallback) {
  if (val === undefined || val === null || val === '') return fallback
  const n = parseInt(val, 10)
  return Number.isNaN(n) || n < 0 ? fallback : n
}

async function findActiveKeyByPlain(plainKey) {
  if (!plainKey || typeof plainKey !== 'string') return null
  const keyHash = hashApiKey(plainKey.trim())
  const row = await get(
    `SELECT id, name, email, keyPrefix, status, maxInstances,
            rateLimitPerMinute, rateLimitPerHour, rateLimitPerDay, rateLimitPerWeek,
            lastUsedAt, createdAt, updatedAt
     FROM api_keys WHERE keyHash = ?`,
    [keyHash]
  )
  if (!row) return null
  return row
}

async function touchLastUsed(id) {
  if (!id) return
  run('UPDATE api_keys SET lastUsedAt = ? WHERE id = ?', [new Date().toISOString(), id]).catch(() => {})
}

async function listApiKeys() {
  return await query(`
    SELECT
      k.id,
      k.name,
      k.email,
      k.keyPrefix,
      k.status,
      k.maxInstances,
      k.rateLimitPerMinute,
      k.rateLimitPerHour,
      k.rateLimitPerDay,
      k.rateLimitPerWeek,
      k.lastUsedAt,
      k.createdAt,
      k.updatedAt,
      COUNT(s.sessionId) AS instancesCount
    FROM api_keys k
    LEFT JOIN sessions s ON s.ownerKeyId = k.id
    GROUP BY k.id
    ORDER BY k.createdAt DESC
  `)
}

async function getApiKeyById(id) {
  return await get(
    `SELECT id, name, email, keyPrefix, status, maxInstances,
            rateLimitPerMinute, rateLimitPerHour, rateLimitPerDay, rateLimitPerWeek,
            lastUsedAt, createdAt, updatedAt
     FROM api_keys WHERE id = ?`,
    [id]
  )
}

async function createApiKey({
  name,
  email,
  maxInstances = 1,
  rateLimitPerMinute,
  rateLimitPerHour,
  rateLimitPerDay,
  rateLimitPerWeek
}) {
  const cleanName = String(name || '').trim()
  const cleanEmail = String(email || '').trim().toLowerCase()
  const limit = Math.max(1, parseInt(maxInstances, 10) || 1)
  const rlMin = parseLimit(rateLimitPerMinute, DEFAULT_RATE_LIMITS.rateLimitPerMinute)
  const rlHour = parseLimit(rateLimitPerHour, DEFAULT_RATE_LIMITS.rateLimitPerHour)
  const rlDay = parseLimit(rateLimitPerDay, DEFAULT_RATE_LIMITS.rateLimitPerDay)
  const rlWeek = parseLimit(rateLimitPerWeek, DEFAULT_RATE_LIMITS.rateLimitPerWeek)

  if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Nome e e-mail válidos são obrigatórios')
  }

  const existing = await get('SELECT id FROM api_keys WHERE email = ?', [cleanEmail])
  if (existing) {
    throw new Error('Já existe uma API Key cadastrada para este e-mail')
  }

  const { plainKey, keyHash, keyPrefix } = generateRawApiKey()
  const now = new Date().toISOString()

  const result = await run(`
    INSERT INTO api_keys (
      name, email, keyHash, keyPrefix, status, maxInstances,
      rateLimitPerMinute, rateLimitPerHour, rateLimitPerDay, rateLimitPerWeek,
      createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [cleanName, cleanEmail, keyHash, keyPrefix, API_KEY_STATUS.ACTIVE, limit, rlMin, rlHour, rlDay, rlWeek, now, now])

  const created = await getApiKeyById(result.lastID)
  return { ...created, apiKey: plainKey }
}

async function updateApiKey(id, {
  name,
  email,
  status,
  maxInstances,
  rateLimitPerMinute,
  rateLimitPerHour,
  rateLimitPerDay,
  rateLimitPerWeek
}) {
  const existing = await getApiKeyById(id)
  if (!existing) {
    throw new Error('API Key não encontrada')
  }

  const updatedName = name !== undefined ? String(name).trim() : existing.name
  const updatedEmail = email !== undefined ? String(email).trim().toLowerCase() : existing.email
  const updatedMax = maxInstances !== undefined ? Math.max(1, parseInt(maxInstances, 10) || 1) : existing.maxInstances
  const updatedStatus = status !== undefined ? String(status).toUpperCase() : existing.status
  const rlMin = parseLimit(rateLimitPerMinute, existing.rateLimitPerMinute)
  const rlHour = parseLimit(rateLimitPerHour, existing.rateLimitPerHour)
  const rlDay = parseLimit(rateLimitPerDay, existing.rateLimitPerDay)
  const rlWeek = parseLimit(rateLimitPerWeek, existing.rateLimitPerWeek)

  if (!updatedName || !updatedEmail || !updatedEmail.includes('@')) {
    throw new Error('Nome e e-mail válidos são obrigatórios')
  }
  if (!VALID_STATUSES.includes(updatedStatus)) {
    throw new Error(`Status inválido. Use: ${VALID_STATUSES.join(', ')}`)
  }

  const now = new Date().toISOString()
  await run(`
    UPDATE api_keys
    SET name = ?, email = ?, status = ?, maxInstances = ?,
        rateLimitPerMinute = ?, rateLimitPerHour = ?, rateLimitPerDay = ?, rateLimitPerWeek = ?,
        updatedAt = ?
    WHERE id = ?
  `, [updatedName, updatedEmail, updatedStatus, updatedMax, rlMin, rlHour, rlDay, rlWeek, now, id])

  return await getApiKeyById(id)
}

async function rotateApiKey(id) {
  const existing = await getApiKeyById(id)
  if (!existing) {
    throw new Error('API Key não encontrada')
  }

  const { plainKey, keyHash, keyPrefix } = generateRawApiKey()
  const now = new Date().toISOString()

  await run(`
    UPDATE api_keys
    SET keyHash = ?, keyPrefix = ?, status = ?, updatedAt = ?
    WHERE id = ?
  `, [keyHash, keyPrefix, API_KEY_STATUS.ACTIVE, now, id])

  const updated = await getApiKeyById(id)
  return { ...updated, apiKey: plainKey }
}

async function deleteApiKey(id) {
  const existing = await getApiKeyById(id)
  if (!existing) {
    throw new Error('API Key não encontrada')
  }
  await run('DELETE FROM api_keys WHERE id = ?', [id])
  return true
}

module.exports = {
  API_KEY_STATUS,
  VALID_STATUSES,
  findActiveKeyByPlain,
  touchLastUsed,
  listApiKeys,
  getApiKeyById,
  createApiKey,
  updateApiKey,
  rotateApiKey,
  deleteApiKey
}
