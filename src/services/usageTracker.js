const { query, get, run } = require('../database')

const FLUSH_INTERVAL_MS = 5000

// Contadores em memória por janela (minuto e hora)
const minuteWindows = new Map() // key -> { count, resetAt }
const hourWindows = new Map() // key -> { count, resetAt }

// Cache de uso diário/semanal carregado do SQLite + deltas pendentes
const pendingFlush = new Map() // `${sessionId}|${date}` -> { sessionId, ownerKeyId, date, totalRequests, messagesSent, messagesReceived, rateLimitedCount, lastRequestAt }
const hydratedDays = new Map() // `${sessionId}|${date}` -> base totalRequests from DB

function getTodayDateStr(now = new Date()) {
  return now.toISOString().slice(0, 10)
}

function getDateDaysAgo(days) {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

function getOrCreatePending(sessionId, ownerKeyId = null) {
  const date = getTodayDateStr()
  const key = `${sessionId}|${date}`
  let entry = pendingFlush.get(key)
  if (!entry) {
    entry = {
      sessionId,
      ownerKeyId,
      date,
      totalRequests: 0,
      messagesSent: 0,
      messagesReceived: 0,
      rateLimitedCount: 0,
      lastRequestAt: new Date().toISOString()
    }
    pendingFlush.set(key, entry)
  } else if (ownerKeyId && !entry.ownerKeyId) {
    entry.ownerKeyId = ownerKeyId
  }
  entry.lastRequestAt = new Date().toISOString()
  return entry
}

async function flushPendingToDb() {
  if (pendingFlush.size === 0) return
  const batch = Array.from(pendingFlush.values())
  pendingFlush.clear()

  for (const item of batch) {
    try {
      await run(`
        INSERT INTO instance_usage_daily (
          sessionId, ownerKeyId, date, totalRequests, messagesSent, messagesReceived, rateLimitedCount, lastRequestAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(sessionId, date) DO UPDATE SET
          ownerKeyId = COALESCE(excluded.ownerKeyId, instance_usage_daily.ownerKeyId),
          totalRequests = instance_usage_daily.totalRequests + excluded.totalRequests,
          messagesSent = instance_usage_daily.messagesSent + excluded.messagesSent,
          messagesReceived = instance_usage_daily.messagesReceived + excluded.messagesReceived,
          rateLimitedCount = instance_usage_daily.rateLimitedCount + excluded.rateLimitedCount,
          lastRequestAt = excluded.lastRequestAt
      `, [
        item.sessionId,
        item.ownerKeyId,
        item.date,
        item.totalRequests,
        item.messagesSent,
        item.messagesReceived,
        item.rateLimitedCount,
        item.lastRequestAt
      ])

      const key = `${item.sessionId}|${item.date}`
      if (hydratedDays.has(key)) {
        hydratedDays.set(key, hydratedDays.get(key) + item.totalRequests)
      }
    } catch (err) {
      console.error('[UsageTracker] Erro ao persistir métricas no SQLite:', err.message)
    }
  }
}

const flushTimer = setInterval(flushPendingToDb, FLUSH_INTERVAL_MS)
if (typeof flushTimer.unref === 'function') {
  flushTimer.unref()
}

function consumeFixedWindow(map, key, durationMs) {
  const now = Date.now()
  let state = map.get(key)
  if (!state || now >= state.resetAt) {
    state = { count: 0, resetAt: now + durationMs }
    map.set(key, state)
  }
  return state
}

async function getDayAndWeekTotals(sessionId) {
  const today = getTodayDateStr()
  const weekStart = getDateDaysAgo(6)
  const dayKey = `${sessionId}|${today}`

  let dayBase = hydratedDays.get(dayKey)
  if (dayBase === undefined) {
    const row = await get(
      'SELECT totalRequests FROM instance_usage_daily WHERE sessionId = ? AND date = ?',
      [sessionId, today]
    )
    dayBase = row ? row.totalRequests : 0
    hydratedDays.set(dayKey, dayBase)
  }

  const weekRow = await get(
    'SELECT COALESCE(SUM(totalRequests), 0) AS total FROM instance_usage_daily WHERE sessionId = ? AND date >= ? AND date < ?',
    [sessionId, weekStart, today]
  )
  const priorWeekTotal = weekRow ? weekRow.total : 0
  const pending = pendingFlush.get(dayKey)
  const pendingReqs = pending ? pending.totalRequests : 0

  const dayTotal = dayBase + pendingReqs
  const weekTotal = priorWeekTotal + dayTotal
  return { dayTotal, weekTotal }
}

/**
 * Avalia e contabiliza uma requisição nas 4 janelas (minuto, hora, dia, semana).
 * Admin não é bloqueado, mas ainda contabiliza estatísticas.
 */
async function checkAndConsume(sessionId, auth) {
  const ownerKeyId = auth && auth.role === 'user' ? auth.apiKeyId : null
  const isAdmin = !auth || auth.role === 'admin'
  const bucketKey = ownerKeyId ? `key:${ownerKeyId}:${sessionId}` : `session:${sessionId}`

  const minState = consumeFixedWindow(minuteWindows, bucketKey, 60 * 1000)
  const hourState = consumeFixedWindow(hourWindows, bucketKey, 60 * 60 * 1000)

  if (isAdmin) {
    minState.count++
    hourState.count++
    getOrCreatePending(sessionId, null).totalRequests++
    return { allowed: true, window: 'minute', limit: 0, remaining: 0, resetAt: minState.resetAt }
  }

  const limits = {
    minute: auth.rateLimitPerMinute ?? 60,
    hour: auth.rateLimitPerHour ?? 1000,
    day: auth.rateLimitPerDay ?? 5000,
    week: auth.rateLimitPerWeek ?? 25000
  }

  const { dayTotal, weekTotal } = await getDayAndWeekTotals(sessionId)

  const now = Date.now()
  const endOfDay = new Date()
  endOfDay.setUTCHours(23, 59, 59, 999)

  const checks = [
    { name: 'minute', label: 'por minuto', limit: limits.minute, current: minState.count, resetAt: minState.resetAt },
    { name: 'hour', label: 'por hora', limit: limits.hour, current: hourState.count, resetAt: hourState.resetAt },
    { name: 'day', label: 'diário', limit: limits.day, current: dayTotal, resetAt: endOfDay.getTime() },
    { name: 'week', label: 'semanal', limit: limits.week, current: weekTotal, resetAt: endOfDay.getTime() }
  ]

  for (const check of checks) {
    if (check.limit > 0 && check.current >= check.limit) {
      getOrCreatePending(sessionId, ownerKeyId).rateLimitedCount++
      const retryAfterSec = Math.max(1, Math.ceil((check.resetAt - now) / 1000))
      return {
        allowed: false,
        window: check.name,
        limit: check.limit,
        remaining: 0,
        resetAt: check.resetAt,
        retryAfterSec,
        message: `Limite ${check.label} atingido (${check.current}/${check.limit})`
      }
    }
  }

  // Permitido: incrementa todas as janelas
  minState.count++
  hourState.count++
  getOrCreatePending(sessionId, ownerKeyId).totalRequests++

  const activeWindow = checks.find(c => c.limit > 0) || checks[0]
  return {
    allowed: true,
    window: activeWindow.name,
    limit: activeWindow.limit,
    remaining: activeWindow.limit > 0 ? Math.max(0, activeWindow.limit - (activeWindow.current + 1)) : 0,
    resetAt: activeWindow.resetAt
  }
}

function recordMessageSent(sessionId, ownerKeyId = null) {
  if (!sessionId) return
  getOrCreatePending(sessionId, ownerKeyId).messagesSent++
}

function recordMessageReceived(sessionId) {
  if (!sessionId) return
  getOrCreatePending(sessionId, null).messagesReceived++
}

async function getSessionUsage(sessionId, limits = null) {
  await flushPendingToDb()

  const today = getTodayDateStr()
  const weekStart = getDateDaysAgo(6)

  const [todayRow, weekRow, historyRows] = await Promise.all([
    get('SELECT * FROM instance_usage_daily WHERE sessionId = ? AND date = ?', [sessionId, today]),
    get(`
      SELECT
        COALESCE(SUM(totalRequests), 0) AS totalRequests,
        COALESCE(SUM(messagesSent), 0) AS messagesSent,
        COALESCE(SUM(messagesReceived), 0) AS messagesReceived,
        COALESCE(SUM(rateLimitedCount), 0) AS rateLimitedCount
      FROM instance_usage_daily
      WHERE sessionId = ? AND date >= ?
    `, [sessionId, weekStart]),
    query(`
      SELECT date, totalRequests, messagesSent, messagesReceived, rateLimitedCount, lastRequestAt
      FROM instance_usage_daily
      WHERE sessionId = ? AND date >= ?
      ORDER BY date DESC
    `, [sessionId, weekStart])
  ])

  // Contadores ao vivo de minuto e hora (somando qualquer bucket da sessão)
  let currentMinute = 0
  let currentHour = 0
  const now = Date.now()
  for (const [k, v] of minuteWindows.entries()) {
    if (k.endsWith(`:${sessionId}`) && now < v.resetAt) currentMinute += v.count
  }
  for (const [k, v] of hourWindows.entries()) {
    if (k.endsWith(`:${sessionId}`) && now < v.resetAt) currentHour += v.count
  }

  return {
    sessionId,
    currentMinute,
    currentHour,
    today: {
      date: today,
      totalRequests: todayRow ? todayRow.totalRequests : 0,
      messagesSent: todayRow ? todayRow.messagesSent : 0,
      messagesReceived: todayRow ? todayRow.messagesReceived : 0,
      rateLimitedCount: todayRow ? todayRow.rateLimitedCount : 0,
      lastRequestAt: todayRow ? todayRow.lastRequestAt : null
    },
    week: {
      totalRequests: weekRow ? weekRow.totalRequests : 0,
      messagesSent: weekRow ? weekRow.messagesSent : 0,
      messagesReceived: weekRow ? weekRow.messagesReceived : 0,
      rateLimitedCount: weekRow ? weekRow.rateLimitedCount : 0
    },
    limits: limits || null,
    history: historyRows
  }
}

module.exports = {
  checkAndConsume,
  recordMessageSent,
  recordMessageReceived,
  getSessionUsage,
  flushPendingToDb
}
