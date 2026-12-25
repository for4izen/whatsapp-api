const crypto = require('crypto')
const { globalApiKey, rateLimitMax, rateLimitWindowMs } = require('./config')
const { sendErrorResponse } = require('./utils')
const { validateSession } = require('./sessions')
const { findActiveKeyByPlain, touchLastUsed, API_KEY_STATUS } = require('./database/apiKeyManager')
const { getSessionById } = require('./database/sessionManager')
const { checkAndConsume } = require('./services/usageTracker')
const rateLimiting = require('express-rate-limit')

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

const apikey = async (req, res, next) => {
  /*
    #swagger.security = [{
          "apiKeyAuth": []
    }]
  */
  const providedKey = req.headers['x-api-key']

  if (!providedKey) {
    if (!globalApiKey) {
      req.auth = { role: 'admin' }
      return next()
    }
    return sendErrorResponse(res, 403, 'API key is required')
  }

  // 1. Master Admin API Key (.env)
  if (globalApiKey && safeEqual(providedKey, globalApiKey)) {
    req.auth = { role: 'admin' }
    return next()
  }

  // 2. Per-user API Key (SQLite api_keys)
  try {
    const keyRecord = await findActiveKeyByPlain(providedKey)
    if (!keyRecord) {
      return sendErrorResponse(res, 403, 'Invalid API key')
    }
    if (keyRecord.status !== API_KEY_STATUS.ACTIVE) {
      return sendErrorResponse(res, 403, `API key is ${keyRecord.status.toLowerCase()}`)
    }
    req.auth = {
      role: 'user',
      apiKeyId: keyRecord.id,
      name: keyRecord.name,
      email: keyRecord.email,
      maxInstances: keyRecord.maxInstances,
      rateLimitPerMinute: keyRecord.rateLimitPerMinute,
      rateLimitPerHour: keyRecord.rateLimitPerHour,
      rateLimitPerDay: keyRecord.rateLimitPerDay,
      rateLimitPerWeek: keyRecord.rateLimitPerWeek
    }
    touchLastUsed(keyRecord.id)
    return next()
  } catch (err) {
    return sendErrorResponse(res, 500, 'Authentication error')
  }
}

const requireAdmin = (req, res, next) => {
  if (!req.auth || req.auth.role !== 'admin') {
    return sendErrorResponse(res, 403, 'Admin privileges required')
  }
  next()
}

const sessionOwnership = async (req, res, next) => {
  if (!req.auth || req.auth.role === 'admin') {
    return next()
  }
  const sessionId = req.params.sessionId
  if (!sessionId) {
    return next()
  }
  try {
    const record = await getSessionById(sessionId)
    if (!record || record.ownerKeyId !== req.auth.apiKeyId) {
      return sendErrorResponse(res, 403, 'Access denied to this session')
    }
    return next()
  } catch (err) {
    return sendErrorResponse(res, 500, 'Ownership verification failed')
  }
}

const sessionNameValidation = async (req, res, next) => {
  if (!/^[\w-]+$/.test(req.params.sessionId)) {
    return sendErrorResponse(res, 422, 'Session should be alphanumerical or -')
  }
  next()
}

const sessionValidation = async (req, res, next) => {
  const validation = await validateSession(req.params.sessionId)
  if (validation.success !== true) {
    return sendErrorResponse(res, 404, validation.message)
  }
  next()
}

const instanceRateLimiter = async (req, res, next) => {
  const sessionId = req.params.sessionId
  if (!sessionId) return next()
  try {
    const result = await checkAndConsume(sessionId, req.auth)
    if (result.limit > 0) {
      res.setHeader('X-RateLimit-Limit', String(result.limit))
      res.setHeader('X-RateLimit-Remaining', String(result.remaining))
      res.setHeader('X-RateLimit-Reset', String(Math.ceil(result.resetAt / 1000)))
      res.setHeader('X-RateLimit-Window', result.window)
    }
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec))
      return res.status(429).json({
        success: false,
        error: result.message,
        window: result.window,
        limit: result.limit,
        retryAfterSec: result.retryAfterSec
      })
    }
    return next()
  } catch (err) {
    return next()
  }
}

const rateLimiter = rateLimiting({
  max: rateLimitMax,
  windowMs: rateLimitWindowMs,
  message: "You can't make any more requests at the moment. Try again later"
})

const sessionSwagger = async (req, res, next) => {
  /* #swagger.tags = ['Session'] */
  next()
}

const clientSwagger = async (req, res, next) => {
  /* #swagger.tags = ['Client'] */
  next()
}

const contactSwagger = async (req, res, next) => {
  /* #swagger.tags = ['Contact'] */
  next()
}

const messageSwagger = async (req, res, next) => {
  /* #swagger.tags = ['Message'] */
  next()
}

const chatSwagger = async (req, res, next) => {
  /* #swagger.tags = ['Chat'] */
  next()
}

const groupChatSwagger = async (req, res, next) => {
  /* #swagger.tags = ['Group Chat'] */
  next()
}

module.exports = {
  sessionValidation,
  apikey,
  requireAdmin,
  sessionOwnership,
  instanceRateLimiter,
  sessionNameValidation,
  sessionSwagger,
  clientSwagger,
  contactSwagger,
  messageSwagger,
  chatSwagger,
  groupChatSwagger,
  rateLimiter
}
