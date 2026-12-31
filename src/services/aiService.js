const axios = require('axios')

const AI_PROVIDERS = Object.freeze({
  GEMINI: 'gemini',
  OPENAI: 'openai'
})

const DEFAULT_MODELS = Object.freeze({
  gemini: 'gemini-2.0-flash',
  openai: 'gpt-4o-mini'
})

function buildSystemInstruction(systemPrompt, contactName = '', variables = {}) {
  let prompt = (systemPrompt || 'Você é um assistente virtual prestativo e objetivo atendendo via WhatsApp.').trim()
  prompt = prompt.replace(/{nome}/gi, contactName || 'cliente')
  if (variables && typeof variables === 'object') {
    for (const [k, v] of Object.entries(variables)) {
      const safeKey = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      prompt = prompt.replace(new RegExp(`\\{${safeKey}\\}`, 'gi'), String(v ?? ''))
    }
  }
  return prompt
}

async function callGemini({ apiKey, model, systemInstruction, history, userMessage }) {
  const chosenModel = (model || DEFAULT_MODELS.gemini).trim()
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(apiKey)}`

  const contents = []
  for (const item of (history || [])) {
    contents.push({
      role: item.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(item.content || '') }]
    })
  }
  contents.push({ role: 'user', parts: [{ text: String(userMessage || '') }] })

  const res = await axios.post(url, {
    system_instruction: { parts: [{ text: systemInstruction }] },
    contents,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 600
    }
  }, { timeout: 15000 })

  const text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text
  return text ? text.trim() : null
}

async function callOpenAI({ apiKey, model, systemInstruction, history, userMessage }) {
  const chosenModel = (model || DEFAULT_MODELS.openai).trim()
  const messages = [{ role: 'system', content: systemInstruction }]
  for (const item of (history || [])) {
    messages.push({
      role: item.role === 'assistant' ? 'assistant' : 'user',
      content: String(item.content || '')
    })
  }
  messages.push({ role: 'user', content: String(userMessage || '') })

  const res = await axios.post('https://api.openai.com/v1/chat/completions', {
    model: chosenModel,
    messages,
    temperature: 0.7,
    max_tokens: 600
  }, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    timeout: 15000
  })

  const text = res.data?.choices?.[0]?.message?.content
  return text ? text.trim() : null
}

async function generateReply({ provider, apiKey, model, systemPrompt, history = [], userMessage, contactName = '', variables = {} }) {
  if (!apiKey || !userMessage) return null
  const cleanProvider = String(provider || AI_PROVIDERS.GEMINI).toLowerCase()
  const systemInstruction = buildSystemInstruction(systemPrompt, contactName, variables)

  try {
    if (cleanProvider === AI_PROVIDERS.OPENAI) {
      return await callOpenAI({ apiKey: apiKey.trim(), model, systemInstruction, history, userMessage })
    }
    return await callGemini({ apiKey: apiKey.trim(), model, systemInstruction, history, userMessage })
  } catch (err) {
    const status = err.response?.status ? ` (HTTP ${err.response.status})` : ''
    console.error(`[AIService] Falha ao chamar ${cleanProvider}${status}:`, err.message)
    return null
  }
}

module.exports = {
  AI_PROVIDERS,
  DEFAULT_MODELS,
  generateReply
}
