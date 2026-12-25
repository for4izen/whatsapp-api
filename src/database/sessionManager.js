const { query, get, run } = require('./index')

/**
 * Retorna todas as sessões salvas no SQLite (opcionalmente filtradas por ownerKeyId)
 */
async function getAllSessions(ownerKeyId = null) {
  if (ownerKeyId !== null && ownerKeyId !== undefined) {
    return await query('SELECT * FROM sessions WHERE ownerKeyId = ? ORDER BY createdAt DESC', [ownerKeyId])
  }
  return await query(`
    SELECT s.*, k.name AS ownerName, k.email AS ownerEmail
    FROM sessions s
    LEFT JOIN api_keys k ON k.id = s.ownerKeyId
    ORDER BY s.createdAt DESC
  `)
}

/**
 * Retorna uma sessão específica pelo sessionId
 */
async function getSessionById(sessionId) {
  if (!sessionId) return null
  return await get('SELECT * FROM sessions WHERE sessionId = ?', [sessionId])
}

/**
 * Conta quantas sessões pertencem a uma API Key
 */
async function countSessionsByOwner(ownerKeyId) {
  const row = await get('SELECT COUNT(*) AS total FROM sessions WHERE ownerKeyId = ?', [ownerKeyId])
  return row ? row.total : 0
}

/**
 * Cria ou atualiza os metadados de uma sessão (nome, telefone, tag, webhook, status, ownerKeyId)
 */
async function upsertSession(sessionId, { name = null, phone = null, tag = null, webhook = null, status = null, ownerKeyId = undefined } = {}) {
  if (!sessionId) return null

  const existing = await getSessionById(sessionId)
  const now = new Date().toISOString()

  if (existing) {
    const updatedName = name !== null && name !== undefined ? name : existing.name
    const updatedPhone = phone !== null && phone !== undefined ? phone : existing.phone
    const updatedTag = tag !== null && tag !== undefined ? tag : existing.tag
    const updatedWebhook = webhook !== null && webhook !== undefined ? webhook : existing.webhook
    const updatedStatus = status !== null && status !== undefined ? status : existing.status
    const updatedOwner = ownerKeyId !== undefined ? ownerKeyId : existing.ownerKeyId

    await run(`
      UPDATE sessions
      SET name = ?, phone = ?, tag = ?, webhook = ?, status = ?, ownerKeyId = ?, updatedAt = ?
      WHERE sessionId = ?
    `, [updatedName, updatedPhone, updatedTag, updatedWebhook, updatedStatus, updatedOwner, now, sessionId])

    return await getSessionById(sessionId)
  }

  await run(`
    INSERT INTO sessions (sessionId, name, phone, tag, webhook, status, ownerKeyId, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    sessionId,
    name || sessionId,
    phone || null,
    tag || null,
    webhook || null,
    status || 'DISCONNECTED',
    ownerKeyId !== undefined ? ownerKeyId : null,
    now,
    now
  ])

  return await getSessionById(sessionId)
}

/**
 * Atualiza o status e/ou telefone conectado da sessão
 */
async function updateSessionStatus(sessionId, status, phone = null) {
  if (!sessionId) return
  const now = new Date().toISOString()

  const existing = await getSessionById(sessionId)
  if (existing) {
    const newPhone = phone || existing.phone
    await run(`
      UPDATE sessions
      SET status = ?, phone = ?, updatedAt = ?
      WHERE sessionId = ?
    `, [status, newPhone, now, sessionId])
  } else {
    await run(`
      INSERT INTO sessions (sessionId, name, phone, tag, webhook, status, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [sessionId, sessionId, phone || null, null, null, status, now, now])
  }
}

/**
 * Remove uma sessão do banco
 */
async function deleteSessionRecord(sessionId) {
  if (!sessionId) return
  await run('DELETE FROM sessions WHERE sessionId = ?', [sessionId])
}

module.exports = {
  getAllSessions,
  getSessionById,
  countSessionsByOwner,
  upsertSession,
  updateSessionStatus,
  deleteSessionRecord
}
