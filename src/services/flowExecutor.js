const axios = require('axios')
const aiService = require('./aiService')

const BLOCK_TYPES = Object.freeze({
  MESSAGE: 'message',
  HTTP: 'http',
  AI: 'ai',
  CONDITION: 'condition'
})

const MAX_CHAIN_HOPS = 10

function isSafeExternalUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    const host = parsed.hostname.toLowerCase()
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false
    }
    return true
  } catch (_) {
    return false
  }
}

function getNestedValue(obj, pathStr) {
  if (!obj || !pathStr) return undefined
  const parts = String(pathStr).trim().split('.')
  let current = obj
  for (const part of parts) {
    if (current === null || current === undefined) return undefined
    current = current[part]
  }
  return current
}

function interpolateString(raw, vars = {}) {
  let out = String(raw ?? '')
  for (const [k, v] of Object.entries(vars)) {
    const safeKey = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out.replace(new RegExp(`\\{${safeKey}\\}`, 'gi'), String(v ?? ''))
  }
  return out
}

function evaluateConditionRule(variables, rule) {
  if (!rule || !rule.variable) return false
  const rawVal = variables ? variables[rule.variable] : undefined
  const actual = rawVal === undefined || rawVal === null ? '' : String(rawVal).trim()
  const expected = rule.value === undefined || rule.value === null ? '' : String(rule.value).trim()
  const op = String(rule.operator || 'equals').toLowerCase()

  switch (op) {
    case 'equals':
      return actual.toLowerCase() === expected.toLowerCase()
    case 'not_equals':
      return actual.toLowerCase() !== expected.toLowerCase()
    case 'contains':
      return actual.toLowerCase().includes(expected.toLowerCase())
    case 'not_contains':
      return !actual.toLowerCase().includes(expected.toLowerCase())
    case 'exists':
      return actual.length > 0
    case 'empty':
      return actual.length === 0
    case 'gt':
      return Number(actual.replace(',', '.')) > Number(expected.replace(',', '.'))
    case 'lt':
      return Number(actual.replace(',', '.')) < Number(expected.replace(',', '.'))
    default:
      return false
  }
}

async function executeHttpBlock(step, context) {
  const cfg = step.http || {}
  const nextVars = { ...(context.variables || {}) }
  const url = interpolateString(cfg.url || '', nextVars).trim()
  const method = String(cfg.method || 'POST').toUpperCase()

  if (!url || !isSafeExternalUrl(url)) {
    return { nextStepId: cfg.errorNextStepId || cfg.nextStepId || null, variables: nextVars }
  }

  let headers = { 'Content-Type': 'application/json' }
  if (cfg.headers && typeof cfg.headers === 'object') {
    for (const [hk, hv] of Object.entries(cfg.headers)) {
      headers[hk] = interpolateString(hv, nextVars)
    }
  }

  let data
  if (method !== 'GET' && cfg.body) {
    const interpolatedBody = interpolateString(
      typeof cfg.body === 'string' ? cfg.body : JSON.stringify(cfg.body),
      nextVars
    )
    try {
      data = JSON.parse(interpolatedBody)
    } catch (_) {
      data = interpolatedBody
    }
  }

  try {
    const res = await axios({
      method,
      url,
      headers,
      data,
      timeout: 8000
    })

    const resData = res.data
    nextVars._httpStatus = res.status

    if (Array.isArray(cfg.responseMapping)) {
      for (const mapItem of cfg.responseMapping) {
        if (!mapItem || !mapItem.variable) continue
        const extracted = mapItem.path ? getNestedValue(resData, mapItem.path) : resData
        nextVars[mapItem.variable] = typeof extracted === 'object' && extracted !== null
          ? JSON.stringify(extracted)
          : (extracted ?? '')
      }
    }

    return { nextStepId: cfg.nextStepId || null, variables: nextVars }
  } catch (err) {
    console.error(`[FlowExecutor] Erro no bloco HTTP (${step.id}):`, err.message)
    nextVars._httpError = err.message
    return { nextStepId: cfg.errorNextStepId || cfg.nextStepId || null, variables: nextVars }
  }
}

async function executeAiBlock(step, context) {
  const cfg = step.ai || {}
  const flowAi = context.flowAi || {}
  const nextVars = { ...(context.variables || {}) }

  const apiKey = (cfg.apiKey || flowAi.apiKey || '').trim()
  const provider = cfg.provider || flowAi.provider || 'gemini'
  const model = cfg.model || flowAi.model || ''
  const prompt = interpolateString(cfg.prompt || '{ultima_mensagem}', nextVars)
  const systemPrompt = cfg.systemPrompt || flowAi.systemPrompt || ''
  const saveToVar = (cfg.saveToVariable || 'resposta_ia').trim()

  if (apiKey) {
    const reply = await aiService.generateReply({
      provider,
      apiKey,
      model,
      systemPrompt,
      history: [],
      userMessage: prompt,
      contactName: context.contactName || '',
      variables: nextVars
    })
    nextVars[saveToVar] = reply || ''
  } else {
    nextVars[saveToVar] = ''
  }

  return { nextStepId: cfg.nextStepId || null, variables: nextVars }
}

function executeConditionBlock(step, context) {
  const rules = Array.isArray(step.conditions) ? step.conditions : []
  const vars = context.variables || {}

  for (const rule of rules) {
    if (evaluateConditionRule(vars, rule) && rule.nextStepId) {
      return { nextStepId: rule.nextStepId, variables: vars }
    }
  }
  return { nextStepId: step.defaultNextStepId || null, variables: vars }
}

/**
 * Executa blocos automáticos em cadeia (http -> ai -> condition) até chegar
 * em um bloco de mensagem/menu ou atingir MAX_CHAIN_HOPS.
 */
async function runAutoChain(startStep, steps, context) {
  let currentStep = startStep
  let currentVars = {
    ...(context.variables || {}),
    ultima_mensagem: context.userMessage || '',
    nome: context.contactName || ''
  }
  let hops = 0

  while (currentStep && hops < MAX_CHAIN_HOPS) {
    const blockType = String(currentStep.type || BLOCK_TYPES.MESSAGE).toLowerCase()
    if (blockType === BLOCK_TYPES.MESSAGE) {
      break
    }

    let result = null
    if (blockType === BLOCK_TYPES.HTTP) {
      result = await executeHttpBlock(currentStep, { ...context, variables: currentVars })
    } else if (blockType === BLOCK_TYPES.AI) {
      result = await executeAiBlock(currentStep, { ...context, variables: currentVars })
    } else if (blockType === BLOCK_TYPES.CONDITION) {
      result = executeConditionBlock(currentStep, { ...context, variables: currentVars })
    } else {
      break
    }

    currentVars = result.variables || currentVars
    if (!result.nextStepId) {
      break
    }
    const next = steps.find(s => s.id === result.nextStepId)
    if (!next) {
      break
    }
    currentStep = next
    hops++
  }

  return { finalStep: currentStep, variables: currentVars }
}

module.exports = {
  BLOCK_TYPES,
  getNestedValue,
  evaluateConditionRule,
  runAutoChain
}
