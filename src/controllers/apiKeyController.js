const {
  API_KEY_STATUS,
  listApiKeys,
  createApiKey,
  updateApiKey,
  rotateApiKey,
  deleteApiKey
} = require('../database/apiKeyManager')
const { getAllSessions, upsertSession } = require('../database/sessionManager')
const { query } = require('../database')
const typebotManager = require('../typebotManager')
const { sendErrorResponse } = require('../utils')

const getAuthMe = async (req, res) => {
  res.json({
    success: true,
    auth: req.auth,
    statuses: Object.values(API_KEY_STATUS)
  })
}

const listKeysHandler = async (req, res) => {
  try {
    const keys = await listApiKeys()
    res.json({ success: true, data: keys })
  } catch (error) {
    sendErrorResponse(res, 500, error.message)
  }
}

const createKeyHandler = async (req, res) => {
  try {
    const { name, email, maxInstances, rateLimitPerMinute, rateLimitPerHour, rateLimitPerDay, rateLimitPerWeek } = req.body
    const created = await createApiKey({
      name,
      email,
      maxInstances,
      rateLimitPerMinute,
      rateLimitPerHour,
      rateLimitPerDay,
      rateLimitPerWeek
    })
    res.status(201).json({
      success: true,
      message: 'API Key criada com sucesso. Copie agora — ela não será exibida novamente.',
      data: created
    })
  } catch (error) {
    sendErrorResponse(res, 400, error.message)
  }
}

const updateKeyHandler = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10)
    if (!id) return sendErrorResponse(res, 400, 'ID inválido')
    const { name, email, status, maxInstances, rateLimitPerMinute, rateLimitPerHour, rateLimitPerDay, rateLimitPerWeek } = req.body
    const updated = await updateApiKey(id, {
      name,
      email,
      status,
      maxInstances,
      rateLimitPerMinute,
      rateLimitPerHour,
      rateLimitPerDay,
      rateLimitPerWeek
    })
    res.json({ success: true, data: updated })
  } catch (error) {
    sendErrorResponse(res, 400, error.message)
  }
}

const rotateKeyHandler = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10)
    if (!id) return sendErrorResponse(res, 400, 'ID inválido')
    const rotated = await rotateApiKey(id)
    res.json({
      success: true,
      message: 'Chave rotacionada com sucesso. Copie agora — ela não será exibida novamente.',
      data: rotated
    })
  } catch (error) {
    sendErrorResponse(res, 400, error.message)
  }
}

const deleteKeyHandler = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10)
    if (!id) return sendErrorResponse(res, 400, 'ID inválido')
    await deleteApiKey(id)
    res.json({ success: true, message: 'API Key removida com sucesso' })
  } catch (error) {
    sendErrorResponse(res, 400, error.message)
  }
}

const exportAdminBackupHandler = async (req, res) => {
  try {
    const [sessions, flowRows, apiKeys] = await Promise.all([
      getAllSessions(),
      query('SELECT sessionId, flowData, updatedAt FROM typebot_flows'),
      listApiKeys()
    ])

    const flows = {}
    for (const row of flowRows) {
      try {
        flows[row.sessionId] = JSON.parse(row.flowData)
      } catch (_) {}
    }

    res.json({
      success: true,
      backup: {
        version: 1,
        exportedAt: new Date().toISOString(),
        sessions,
        flows,
        apiKeys
      }
    })
  } catch (error) {
    sendErrorResponse(res, 500, error.message)
  }
}

const restoreAdminBackupHandler = async (req, res) => {
  try {
    const backup = req.body && req.body.backup ? req.body.backup : req.body
    if (!backup || typeof backup !== 'object') {
      return sendErrorResponse(res, 400, 'Arquivo de backup inválido')
    }

    let restoredSessions = 0
    let restoredFlows = 0

    if (Array.isArray(backup.sessions)) {
      for (const s of backup.sessions) {
        if (!s || !s.sessionId) continue
        await upsertSession(s.sessionId, {
          name: s.name,
          phone: s.phone,
          tag: s.tag,
          webhook: s.webhook,
          ownerKeyId: s.ownerKeyId !== undefined ? s.ownerKeyId : null
        })
        restoredSessions++
      }
    }

    if (backup.flows && typeof backup.flows === 'object') {
      for (const [sessionId, flowData] of Object.entries(backup.flows)) {
        try {
          typebotManager.saveFlow(sessionId, flowData)
          restoredFlows++
        } catch (_) {}
      }
    }

    res.json({
      success: true,
      message: `Backup restaurado: ${restoredSessions} instância(s) e ${restoredFlows} fluxo(s).`,
      restoredSessions,
      restoredFlows
    })
  } catch (error) {
    sendErrorResponse(res, 400, error.message)
  }
}

module.exports = {
  getAuthMe,
  listKeysHandler,
  createKeyHandler,
  updateKeyHandler,
  rotateKeyHandler,
  deleteKeyHandler,
  exportAdminBackupHandler,
  restoreAdminBackupHandler
}
