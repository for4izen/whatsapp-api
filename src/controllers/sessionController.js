const qr = require('qr-image')
const { setupSession, deleteSession, reloadSession, validateSession, flushSessions, listAllSessions, sessions } = require('../sessions')
const { getAllSessions, getSessionById, countSessionsByOwner, upsertSession, deleteSessionRecord } = require('../database/sessionManager')
const { getApiKeyById } = require('../database/apiKeyManager')
const { getSessionUsage } = require('../services/usageTracker')
const { sendErrorResponse, waitForNestedObject } = require('../utils')

/**
 * Starts a session for the given session ID.
 *
 * @function
 * @async
 * @param {Object} req - The HTTP request object.
 * @param {Object} res - The HTTP response object.
 * @param {string} req.params.sessionId - The session ID to start.
 * @returns {Promise<void>}
 * @throws {Error} If there was an error starting the session.
 */
const startSession = async (req, res) => {
  // #swagger.summary = 'Start new session'
  // #swagger.description = 'Starts a session for the given session ID.'
  try {
    const sessionId = req.params.sessionId
    const existingRecord = await getSessionById(sessionId)

    // Controle de propriedade e limite de instâncias para usuários comuns
    if (req.auth && req.auth.role === 'user') {
      if (existingRecord && existingRecord.ownerKeyId !== req.auth.apiKeyId) {
        return sendErrorResponse(res, 403, 'Esta instância pertence a outro usuário')
      }
      if (!existingRecord) {
        const currentCount = await countSessionsByOwner(req.auth.apiKeyId)
        if (currentCount >= req.auth.maxInstances) {
          return sendErrorResponse(res, 403, `Limite de instâncias atingido (${req.auth.maxInstances})`)
        }
        await upsertSession(sessionId, { ownerKeyId: req.auth.apiKeyId })
      }
    } else if (req.auth && req.auth.role === 'admin' && req.body && req.body.ownerKeyId !== undefined) {
      const ownerId = req.body.ownerKeyId ? parseInt(req.body.ownerKeyId, 10) : null
      await upsertSession(sessionId, { ownerKeyId: ownerId })
    }

    const setupSessionReturn = setupSession(sessionId)
    if (!setupSessionReturn.success) {
      /* #swagger.responses[422] = {
        description: "Unprocessable Entity.",
        content: {
          "application/json": {
            schema: { "$ref": "#/definitions/ErrorResponse" }
          }
        }
      }
      */
      sendErrorResponse(res, 422, setupSessionReturn.message)
      return
    }
    /* #swagger.responses[200] = {
      description: "Status of the initiated session.",
      content: {
        "application/json": {
          schema: { "$ref": "#/definitions/StartSessionResponse" }
        }
      }
    }
    */
    // wait until the client is created or respond if taking longer
    waitForNestedObject(setupSessionReturn.client, 'pupPage', 15000)
      .then(() => {
        if (!res.headersSent) {
          res.json({ success: true, message: setupSessionReturn.message })
        }
      })
      .catch((err) => {
        if (!res.headersSent) {
          // If pupPage timed out waiting, still return success as browser is initializing in background
          res.json({ success: true, message: 'Session initiated, loading browser...' })
        }
      })
  } catch (error) {
    console.log('startSession ERROR', error)
    if (!res.headersSent) {
      sendErrorResponse(res, 500, error.message)
    }
  }
}

/**
 * Status of the session with the given session ID.
 *
 * @function
 * @async
 * @param {Object} req - The HTTP request object.
 * @param {Object} res - The HTTP response object.
 * @param {string} req.params.sessionId - The session ID to start.
 * @returns {Promise<void>}
 * @throws {Error} If there was an error getting status of the session.
 */
const statusSession = async (req, res) => {
  // #swagger.summary = 'Get session status'
  // #swagger.description = 'Status of the session with the given session ID.'
  try {
    const sessionId = req.params.sessionId
    const sessionData = await validateSession(sessionId)
    /* #swagger.responses[200] = {
      description: "Status of the session.",
      content: {
        "application/json": {
          schema: { "$ref": "#/definitions/StatusSessionResponse" }
        }
      }
    }
    */
    res.json(sessionData)
  } catch (error) {
    console.log('statusSession ERROR', error)
    /* #swagger.responses[500] = {
      description: "Server Failure.",
      content: {
        "application/json": {
          schema: { "$ref": "#/definitions/ErrorResponse" }
        }
      }
    }
    */
    sendErrorResponse(res, 500, error.message)
  }
}

/**
 * QR code of the session with the given session ID.
 *
 * @function
 * @async
 * @param {Object} req - The HTTP request object.
 * @param {Object} res - The HTTP response object.
 * @param {string} req.params.sessionId - The session ID to start.
 * @returns {Promise<void>}
 * @throws {Error} If there was an error getting status of the session.
 */
const sessionQrCode = async (req, res) => {
  // #swagger.summary = 'Get session QR code'
  // #swagger.description = 'QR code of the session with the given session ID.'
  try {
    const sessionId = req.params.sessionId
    const session = sessions.get(sessionId)
    if (!session) {
      return res.json({ success: false, message: 'session_not_found' })
    }
    if (session.qr) {
      return res.json({ success: true, qr: session.qr })
    }
    return res.json({ success: false, message: 'qr code not ready or already scanned' })
  } catch (error) {
    console.log('sessionQrCode ERROR', error)
    /* #swagger.responses[500] = {
      description: "Server Failure.",
      content: {
        "application/json": {
          schema: { "$ref": "#/definitions/ErrorResponse" }
        }
      }
    }
    */
    sendErrorResponse(res, 500, error.message)
  }
}

/**
 * QR code as image of the session with the given session ID.
 *
 * @function
 * @async
 * @param {Object} req - The HTTP request object.
 * @param {Object} res - The HTTP response object.
 * @param {string} req.params.sessionId - The session ID to start.
 * @returns {Promise<void>}
 * @throws {Error} If there was an error getting status of the session.
 */
const sessionQrCodeImage = async (req, res) => {
  // #swagger.summary = 'Get session QR code as image'
  // #swagger.description = 'QR code as image of the session with the given session ID.'
  try {
    const sessionId = req.params.sessionId
    const session = sessions.get(sessionId)
    if (!session) {
      return res.json({ success: false, message: 'session_not_found' })
    }
    if (session.qr) {
      const qrImage = qr.image(session.qr)
      /* #swagger.responses[200] = {
          description: "QR image.",
          content: {
            "image/png": {}
          }
        }
      */
      res.writeHead(200, {
        'Content-Type': 'image/png'
      })
      return qrImage.pipe(res)
    }
    return res.json({ success: false, message: 'qr code not ready or already scanned' })
  } catch (error) {
    console.log('sessionQrCodeImage ERROR', error)
    /* #swagger.responses[500] = {
      description: "Server Failure.",
      content: {
        "application/json": {
          schema: { "$ref": "#/definitions/ErrorResponse" }
        }
      }
    }
    */
    sendErrorResponse(res, 500, error.message)
  }
}

/**
 * Restarts the session with the given session ID.
 *
 * @function
 * @async
 * @param {Object} req - The HTTP request object.
 * @param {Object} res - The HTTP response object.
 * @param {string} req.params.sessionId - The session ID to terminate.
 * @returns {Promise<void>}
 * @throws {Error} If there was an error terminating the session.
 */
const restartSession = async (req, res) => {
  // #swagger.summary = 'Restart session'
  // #swagger.description = 'Restarts the session with the given session ID.'
  try {
    const sessionId = req.params.sessionId
    const validation = await validateSession(sessionId)
    if (validation.message === 'session_not_found') {
      return res.json(validation)
    }
    await reloadSession(sessionId)
    /* #swagger.responses[200] = {
      description: "Sessions restarted.",
      content: {
        "application/json": {
          schema: { "$ref": "#/definitions/RestartSessionResponse" }
        }
      }
    }
    */
    res.json({ success: true, message: 'Restarted successfully' })
  } catch (error) {
    /* #swagger.responses[500] = {
      description: "Server Failure.",
      content: {
        "application/json": {
          schema: { "$ref": "#/definitions/ErrorResponse" }
        }
      }
    }
    */
    console.log('restartSession ERROR', error)
    sendErrorResponse(res, 500, error.message)
  }
}

/**
 * Terminates the session with the given session ID.
 *
 * @function
 * @async
 * @param {Object} req - The HTTP request object.
 * @param {Object} res - The HTTP response object.
 * @param {string} req.params.sessionId - The session ID to terminate.
 * @returns {Promise<void>}
 * @throws {Error} If there was an error terminating the session.
 */
const terminateSession = async (req, res) => {
  // #swagger.summary = 'Terminate session'
  // #swagger.description = 'Terminates the session with the given session ID.'
  try {
    const sessionId = req.params.sessionId
    const validation = await validateSession(sessionId)
    if (validation.message === 'session_not_found') {
      return res.json(validation)
    }
    await deleteSession(sessionId, validation)
    await deleteSessionRecord(sessionId)
    /* #swagger.responses[200] = {
      description: "Sessions terminated.",
      content: {
        "application/json": {
          schema: { "$ref": "#/definitions/TerminateSessionResponse" }
        }
      }
    }
    */
    res.json({ success: true, message: 'Logged out successfully' })
  } catch (error) {
    /* #swagger.responses[500] = {
      description: "Server Failure.",
      content: {
        "application/json": {
          schema: { "$ref": "#/definitions/ErrorResponse" }
        }
      }
    }
    */
    console.log('terminateSession ERROR', error)
    sendErrorResponse(res, 500, error.message)
  }
}

/**
 * Terminates all inactive sessions.
 *
 * @function
 * @async
 * @param {Object} req - The HTTP request object.
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>}
 * @throws {Error} If there was an error terminating the sessions.
 */
const terminateInactiveSessions = async (req, res) => {
  // #swagger.summary = 'Terminate inactive sessions'
  // #swagger.description = 'Terminates all inactive sessions.'
  try {
    await flushSessions(true)
    /* #swagger.responses[200] = {
      description: "Sessions terminated.",
      content: {
        "application/json": {
          schema: { "$ref": "#/definitions/TerminateSessionsResponse" }
        }
      }
    }
    */
    res.json({ success: true, message: 'Flush completed successfully' })
  } catch (error) {
    /* #swagger.responses[500] = {
      description: "Server Failure.",
      content: {
        "application/json": {
          schema: { "$ref": "#/definitions/ErrorResponse" }
        }
      }
    }
    */
    console.log('terminateInactiveSessions ERROR', error)
    sendErrorResponse(res, 500, error.message)
  }
}

/**
 * Terminates all sessions.
 *
 * @function
 * @async
 * @param {Object} req - The HTTP request object.
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>}
 * @throws {Error} If there was an error terminating the sessions.
 */
const terminateAllSessions = async (req, res) => {
  // #swagger.summary = 'Terminate all sessions'
  // #swagger.description = 'Terminates all sessions.'
  try {
    await flushSessions(false)
    /* #swagger.responses[200] = {
      description: "Sessions terminated.",
      content: {
        "application/json": {
          schema: { "$ref": "#/definitions/TerminateSessionsResponse" }
        }
      }
    }
    */
    res.json({ success: true, message: 'Flush completed successfully' })
  } catch (error) {
  /* #swagger.responses[500] = {
      description: "Server Failure.",
      content: {
        "application/json": {
          schema: { "$ref": "#/definitions/ErrorResponse" }
        }
      }
    }
    */
    console.log('terminateAllSessions ERROR', error)
    sendErrorResponse(res, 500, error.message)
  }
}

/**
 * Lists all active and saved sessions.
 *
 * @function
 * @async
 * @param {Object} req - The HTTP request object.
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>}
 */
const listSessions = async (req, res) => {
  // #swagger.summary = 'List all sessions'
  // #swagger.description = 'Lists all active in-memory and saved disk sessions.'
  try {
    const sessionList = await listAllSessions()
    if (req.auth && req.auth.role === 'user') {
      const owned = await getAllSessions(req.auth.apiKeyId)
      const ownedIds = new Set(owned.map(s => s.sessionId))
      const filtered = sessionList.filter(s => ownedIds.has(s.sessionId))
      return res.json({ success: true, message: 'Sessions retrieved successfully', data: filtered })
    }
    // Admin: enriquece cada sessão com o dono (ownerName / ownerEmail)
    const dbSessions = await getAllSessions()
    const metaMap = new Map(dbSessions.map(s => [s.sessionId, s]))
    const enriched = sessionList.map(s => {
      const meta = metaMap.get(s.sessionId)
      return {
        ...s,
        ownerKeyId: meta ? meta.ownerKeyId : null,
        ownerName: meta ? meta.ownerName : null,
        ownerEmail: meta ? meta.ownerEmail : null
      }
    })
    res.json({ success: true, message: 'Sessions retrieved successfully', data: enriched })
  } catch (error) {
    console.error('listSessions ERROR', error)
    sendErrorResponse(res, 500, 'Failed to list sessions')
  }
}

/**
 * Retorna todas as sessões cadastradas no SQLite (com nome, telefone, tag, webhook)
 */
const listDatabaseSessionsHandler = async (req, res) => {
  try {
    const ownerFilter = req.auth && req.auth.role === 'user' ? req.auth.apiKeyId : null
    const list = await getAllSessions(ownerFilter)
    res.json({ success: true, data: list })
  } catch (error) {
    sendErrorResponse(res, 500, error.message)
  }
}

/**
 * Retorna ou atualiza metadados de uma sessão específica (nome, tag, webhook, telefone)
 */
const getSessionMetaHandler = async (req, res) => {
  try {
    const data = await getSessionById(req.params.sessionId)
    res.json({ success: true, data })
  } catch (error) {
    sendErrorResponse(res, 500, error.message)
  }
}

const updateSessionMetaHandler = async (req, res) => {
  try {
    const { name, phone, tag, webhook, ownerKeyId } = req.body
    const payload = { name, phone, tag, webhook }
    if (req.auth && req.auth.role === 'admin' && ownerKeyId !== undefined) {
      payload.ownerKeyId = ownerKeyId ? parseInt(ownerKeyId, 10) : null
    }
    const updated = await upsertSession(req.params.sessionId, payload)
    res.json({ success: true, data: updated })
  } catch (error) {
    sendErrorResponse(res, 500, error.message)
  }
}

const getSessionUsageHandler = async (req, res) => {
  try {
    const sessionId = req.params.sessionId
    let limits = null
    if (req.auth && req.auth.role === 'user') {
      limits = {
        rateLimitPerMinute: req.auth.rateLimitPerMinute,
        rateLimitPerHour: req.auth.rateLimitPerHour,
        rateLimitPerDay: req.auth.rateLimitPerDay,
        rateLimitPerWeek: req.auth.rateLimitPerWeek
      }
    } else {
      const meta = await getSessionById(sessionId)
      if (meta && meta.ownerKeyId) {
        const ownerKey = await getApiKeyById(meta.ownerKeyId)
        if (ownerKey) {
          limits = {
            rateLimitPerMinute: ownerKey.rateLimitPerMinute,
            rateLimitPerHour: ownerKey.rateLimitPerHour,
            rateLimitPerDay: ownerKey.rateLimitPerDay,
            rateLimitPerWeek: ownerKey.rateLimitPerWeek
          }
        }
      }
    }
    const usage = await getSessionUsage(sessionId, limits)
    res.json({ success: true, data: usage })
  } catch (error) {
    sendErrorResponse(res, 500, error.message)
  }
}

module.exports = {
  listSessions,
  listDatabaseSessionsHandler,
  startSession,
  statusSession,
  sessionQrCode,
  sessionQrCodeImage,
  restartSession,
  terminateSession,
  terminateInactiveSessions,
  terminateAllSessions,
  getSessionMetaHandler,
  updateSessionMetaHandler,
  getSessionUsageHandler
}
