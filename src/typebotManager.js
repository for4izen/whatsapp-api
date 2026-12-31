const axios = require('axios')
const { MessageMedia } = require('whatsapp-web.js')
const { run, query } = require('./database')
const TYPEBOT_TEMPLATES = require('./typebotTemplates')
const aiService = require('./services/aiService')
const { runAutoChain } = require('./services/flowExecutor')

class TypebotManager {
  constructor() {
    this.flows = {}
    this.userStates = {} // { `${sessionId}:${chatId}`: { stepId, lastInteraction, isHandover, reminderSent, variables: {} } }
    this.reminderTimers = {}
    this.processedMessageIds = new Set()
    this.chatLocks = new Set()
    this.dirtyStateKeys = new Set()
    this.stateSaveTimer = null
    this.initStorage()
  }

  async initStorage() {
    try {
      const stateRows = await query('SELECT stateKey, stateData FROM user_states')
      for (const row of stateRows) {
        try {
          this.userStates[row.stateKey] = JSON.parse(row.stateData)
        } catch (_) {}
      }
    } catch (err) {
      console.error('[TypebotManager] Erro ao carregar user_states do SQLite:', err.message)
      this.userStates = {}
    }

    try {
      const flowRows = await query('SELECT sessionId, flowData FROM typebot_flows')
      for (const row of flowRows) {
        try {
          this.flows[row.sessionId] = JSON.parse(row.flowData)
        } catch (err) {
          console.error(`[TypebotManager] Erro ao parsear fluxo ${row.sessionId}:`, err.message)
        }
      }
    } catch (err) {
      console.error('[TypebotManager] Erro ao carregar fluxos do SQLite:', err.message)
    }
  }

  saveSessionFlow(sessionId) {
    if (!sessionId || !this.flows[sessionId]) return
    const flowJson = JSON.stringify(this.flows[sessionId])
    const now = new Date().toISOString()
    run(`
      INSERT INTO typebot_flows (sessionId, flowData, updatedAt)
      VALUES (?, ?, ?)
      ON CONFLICT(sessionId) DO UPDATE SET
        flowData = excluded.flowData,
        updatedAt = excluded.updatedAt
    `, [sessionId, flowJson, now]).catch(err => {
      console.error(`[TypebotManager] Erro ao persistir fluxo ${sessionId} no SQLite:`, err.message)
    })
  }

  saveFlows() {
    for (const sessionId of Object.keys(this.flows)) {
      this.saveSessionFlow(sessionId)
    }
  }

  saveUserStates(stateKey = null) {
    if (stateKey) {
      this.dirtyStateKeys.add(stateKey)
    }
    if (this.stateSaveTimer) {
      clearTimeout(this.stateSaveTimer)
    }
    this.stateSaveTimer = setTimeout(async () => {
      const keysToSave = this.dirtyStateKeys.size > 0
        ? Array.from(this.dirtyStateKeys)
        : Object.keys(this.userStates)
      this.dirtyStateKeys.clear()

      try {
        const now = new Date().toISOString()
        for (const key of keysToSave) {
          const state = this.userStates[key]
          if (!state) continue
          const sepIdx = key.indexOf(':')
          const sessionId = sepIdx !== -1 ? key.slice(0, sepIdx) : 'default'
          const chatId = sepIdx !== -1 ? key.slice(sepIdx + 1) : key
          await run(`
            INSERT INTO user_states (stateKey, sessionId, chatId, stateData, updatedAt)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(stateKey) DO UPDATE SET
              stateData = excluded.stateData,
              updatedAt = excluded.updatedAt
          `, [key, sessionId, chatId, JSON.stringify(state), now])
        }
      } catch (err) {
        console.error('[TypebotManager] Erro ao persistir user_states no SQLite:', err.message)
      }
    }, 300)
  }

  validateInputValue(rawText, validationType = 'text') {
    const val = (rawText || '').trim()
    if (!val) return { valid: false, value: '' }

    switch (validationType) {
      case 'number': {
        const normalized = val.replace(',', '.')
        return { valid: !Number.isNaN(Number(normalized)), value: val }
      }
      case 'email': {
        const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)
        return { valid: ok, value: val.toLowerCase() }
      }
      case 'phone': {
        const digits = val.replace(/\D/g, '')
        return { valid: digits.length >= 10 && digits.length <= 15, value: digits }
      }
      case 'cpf': {
        const digits = val.replace(/\D/g, '')
        return { valid: digits.length === 11, value: digits }
      }
      default:
        return { valid: val.length > 0, value: val }
    }
  }

  matchKeywordStep(steps, rawText) {
    const text = (rawText || '').trim().toLowerCase()
    if (!text || !Array.isArray(steps)) return null

    for (const step of steps) {
      if (!Array.isArray(step.keywords) || step.keywords.length === 0) continue
      for (const kw of step.keywords) {
        const cleanKw = String(kw || '').trim().toLowerCase()
        if (cleanKw && text.includes(cleanKw)) {
          return step
        }
      }
    }
    return null
  }

  matchOption(options, rawText) {
    if (!options || !Array.isArray(options) || options.length === 0) return null
    const text = (rawText || '').trim().toLowerCase()
    if (!text) return null

    const exactMatch = options.find(opt => {
      const key = (opt.key || '').trim().toLowerCase()
      const label = (opt.label || '').trim().toLowerCase()
      return key === text || label === text
    })
    if (exactMatch) return exactMatch

    const leadingNumberMatch = text.match(/^(\d+)(?:[.\-)\s]|$)/)
    const trailingNumberMatch = text.match(/(?:op[çc][aã]o|numero|item|escolho|quero)\s*(\d+)/i)
    const candidateNumber = leadingNumberMatch ? leadingNumberMatch[1] : (trailingNumberMatch ? trailingNumberMatch[1] : null)

    if (candidateNumber) {
      const keyMatch = options.find(opt => (opt.key || '').trim() === candidateNumber)
      if (keyMatch) return keyMatch
    }

    if (text.length >= 3) {
      const partialLabelMatch = options.find(opt => {
        const label = (opt.label || '').trim().toLowerCase()
        return label.includes(text) || text.includes(label)
      })
      if (partialLabelMatch) return partialLabelMatch
    }

    return null
  }

  validateFlow(flowData) {
    const errors = []
    if (!flowData || typeof flowData !== 'object') {
      return { valid: false, errors: ['Estrutura do fluxo inválida'] }
    }
    const steps = flowData.steps || []
    if (!Array.isArray(steps) || steps.length === 0) {
      return { valid: false, errors: ['O fluxo precisa de pelo menos uma etapa (step)'] }
    }

    const stepIds = new Set(steps.map(s => s.id))
    let hasInitial = false

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]
      if (!step.id) errors.push(`Etapa #${i + 1} não possui 'id'`)
      if (step.isInitial) hasInitial = true

      if (step.input && step.input.enabled) {
        if (!step.input.variable || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(step.input.variable)) {
          errors.push(`Etapa "${step.title || step.id}" possui nome de variável inválido`)
        }
        if (step.input.nextStepId && !stepIds.has(step.input.nextStepId)) {
          errors.push(`Captura na etapa "${step.title || step.id}" aponta para nextStepId inexistente: "${step.input.nextStepId}"`)
        }
      }

      if (Array.isArray(step.options)) {
        for (const opt of step.options) {
          if (!opt.nextStepId) {
            errors.push(`Opção "${opt.label || opt.key}" na etapa "${step.title || step.id}" não tem 'nextStepId'`)
          } else if (!stepIds.has(opt.nextStepId)) {
            errors.push(`Opção "${opt.label || opt.key}" na etapa "${step.title || step.id}" aponta para nextStepId inexistente: "${opt.nextStepId}"`)
          }
        }
      }
    }

    if (!hasInitial && steps.length > 0) {
      steps[0].isInitial = true
    }

    return { valid: errors.length === 0, errors }
  }

  getTemplates() {
    return TYPEBOT_TEMPLATES
  }

  getDefaultConfig(sessionId) {
    const defaultTemplate = TYPEBOT_TEMPLATES.geral
    return {
      enabled: false,
      ignoreGroups: true,
      resetKeyword: 'menu',
      sessionTimeoutMinutes: 30,
      handoverTimeoutMinutes: 60,
      typingDelaySeconds: 2,
      simulateTyping: true,
      invalidOptionMessage: 'Opção inválida! Por favor, escolha uma das opções abaixo:',
      reminderEnabled: false,
      reminderTimeoutMinutes: 5,
      reminderMessage: 'Ainda está por aí, {nome}? Digite uma opção para prosseguir ou 0 para o menu principal:',
      businessHours: {
        enabled: false,
        days: [1, 2, 3, 4, 5],
        startTime: '08:00',
        endTime: '18:00',
        outOfHoursMessage: 'Olá {nome}! No momento nosso time está fora do horário de atendimento comercial (Segunda a Sexta, das 08h às 18h).\n\nSua mensagem foi recebida e responderemos logo no início do próximo expediente!'
      },
      ai: {
        enabled: false,
        provider: 'gemini',
        apiKey: '',
        model: '',
        systemPrompt: 'Você é um assistente virtual prestativo e objetivo atendendo via WhatsApp. Responda de forma clara e curta.',
        useAsFallback: true,
        maxHistory: 8
      },
      stats: {
        totalInteractions: 0,
        handoversTriggered: 0,
        stepHits: {}
      },
      steps: defaultTemplate.steps,
      logs: []
    }
  }

  getFlow(sessionId) {
    if (!this.flows[sessionId]) {
      this.flows[sessionId] = this.getDefaultConfig(sessionId)
      this.saveSessionFlow(sessionId)
    }
    return this.flows[sessionId]
  }

  saveFlow(sessionId, flowData) {
    const current = this.getFlow(sessionId)
    const merged = {
      ...current,
      ...flowData,
      updatedAt: new Date().toISOString()
    }
    const validation = this.validateFlow(merged)
    if (!validation.valid) {
      const err = new Error(validation.errors.join('; '))
      err.errors = validation.errors
      throw err
    }
    this.flows[sessionId] = merged
    this.saveSessionFlow(sessionId)
    return this.flows[sessionId]
  }

  clearReminder(stateKey) {
    if (this.reminderTimers[stateKey]) {
      clearTimeout(this.reminderTimers[stateKey])
      delete this.reminderTimers[stateKey]
    }
  }

  scheduleReminder(sessionId, chatId, contactName, step, flow, client) {
    const stateKey = `${sessionId}:${chatId}`
    this.clearReminder(stateKey)

    if (!flow.reminderEnabled || !step.options || step.options.length === 0 || step.isHandover) {
      return
    }

    const waitMs = (flow.reminderTimeoutMinutes || 5) * 60 * 1000
    this.reminderTimers[stateKey] = setTimeout(async () => {
      try {
        const userState = this.userStates[stateKey]
        if (!userState || userState.reminderSent || userState.stepId !== step.id || userState.isHandover) {
          return
        }

        userState.reminderSent = true
        const customPrompt = (flow.reminderMessage || 'Ainda está por aí, {nome}? Digite uma opção para prosseguir ou 0 para o menu principal:')
          .replace(/{nome}/gi, contactName ? contactName.trim() : 'amigo(a)')

        let reminderBody = customPrompt
        if (step.options && step.options.length > 0) {
          const optionsText = step.options.map(opt => `*[${opt.key}]* ${opt.label}`).join('\n')
          reminderBody += `\n\n${optionsText}`
        }

        await client.sendMessage(chatId, reminderBody.trim())

        this.addLog(sessionId, {
          time: new Date().toISOString(),
          from: chatId.replace('@c.us', ''),
          contactName,
          input: '[LEMBRETE AUTOMÁTICO]',
          stepId: step.id,
          stepTitle: step.title,
          isHandover: false
        })
      } catch (err) {
        console.error(`[TypebotManager] Erro ao enviar lembrete para ${chatId}:`, err.message)
      } finally {
        delete this.reminderTimers[stateKey]
      }
    }, waitMs)
  }

  resetUserState(sessionId, chatId = null) {
    if (chatId) {
      const stateKey = `${sessionId}:${chatId}`
      this.clearReminder(stateKey)
      delete this.userStates[stateKey]
      this.dirtyStateKeys.delete(stateKey)
      run('DELETE FROM user_states WHERE stateKey = ?', [stateKey]).catch(err => {
        console.error(`[TypebotManager] Erro ao limpar user_state ${stateKey} no SQLite:`, err.message)
      })
    } else {
      for (const key of Object.keys(this.userStates)) {
        if (key.startsWith(`${sessionId}:`)) {
          this.clearReminder(key)
          delete this.userStates[key]
          this.dirtyStateKeys.delete(key)
        }
      }
      run('DELETE FROM user_states WHERE sessionId = ?', [sessionId]).catch(err => {
        console.error(`[TypebotManager] Erro ao limpar user_states de ${sessionId} no SQLite:`, err.message)
      })
    }
  }

  getGreeting() {
    const hour = new Date().getHours()
    if (hour >= 5 && hour < 12) return 'Bom dia'
    if (hour >= 12 && hour < 18) return 'Boa tarde'
    return 'Boa noite'
  }

  isWithinBusinessHours(businessHours) {
    if (!businessHours || !businessHours.enabled) return true

    const now = new Date()
    const day = now.getDay()
    const activeDays = businessHours.days || [1, 2, 3, 4, 5]
    if (!activeDays.includes(day)) return false

    const [startH, startM] = (businessHours.startTime || '08:00').split(':').map(Number)
    const [endH, endM] = (businessHours.endTime || '18:00').split(':').map(Number)

    const currentMinutes = now.getHours() * 60 + now.getMinutes()
    const startMinutes = startH * 60 + startM
    const endMinutes = endH * 60 + endM

    return currentMinutes >= startMinutes && currentMinutes <= endMinutes
  }

  interpolateText(rawText, contactName = '', phone = '', variables = {}) {
    let msg = (rawText || '')
      .replace(/{nome}/gi, contactName ? contactName.trim() : 'amigo(a)')
      .replace(/{numero}/gi, phone ? phone.replace('@c.us', '') : '')
      .replace(/{saudacao}/gi, this.getGreeting())

    if (variables && typeof variables === 'object') {
      for (const [k, v] of Object.entries(variables)) {
        const safeKey = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        msg = msg.replace(new RegExp(`\\{${safeKey}\\}`, 'gi'), String(v ?? ''))
      }
    }
    return msg
  }

  formatStepMessage(step, contactName = '', phone = '', variables = {}) {
    let msg = this.interpolateText(step.message || '', contactName, phone, variables)

    if (step.options && step.options.length > 0) {
      const optionsText = step.options.map(opt => `*[${opt.key}]* ${opt.label}`).join('\n')
      msg += `\n\n${optionsText}`
    }

    return msg.trim()
  }

  splitBalloons(formattedText) {
    return String(formattedText || '')
      .split(/\r?\n\s*---\s*\r?\n/)
      .map(part => part.trim())
      .filter(Boolean)
  }

  async triggerStepWebhook(sessionId, chatId, contactName, step, variables = {}, userMessage = '') {
    if (!step || !step.webhookUrl || !this.isSafeMediaUrl(step.webhookUrl)) return null
    try {
      const res = await axios.post(step.webhookUrl, {
        event: 'typebot_step_reached',
        sessionId,
        chatId,
        contactName,
        stepId: step.id,
        stepTitle: step.title,
        userMessage,
        variables,
        timestamp: new Date().toISOString()
      }, { timeout: 8000 })
      if (res && res.data && typeof res.data === 'object') {
        return {
          variables: (res.data.variables && typeof res.data.variables === 'object') ? res.data.variables : null,
          message: typeof res.data.message === 'string' && res.data.message.trim() ? res.data.message.trim() : null,
          nextStepId: typeof res.data.nextStepId === 'string' && res.data.nextStepId.trim() ? res.data.nextStepId.trim() : null
        }
      }
      return null
    } catch (err) {
      console.error(`[TypebotManager] Erro no webhook da etapa ${step.id}:`, err.message)
      return null
    }
  }

  async handleIncomingMessage(sessionId, message, client) {
    let stateKey = null
    try {
      const flow = this.getFlow(sessionId)
      if (!flow || !flow.enabled) return

      if (flow.ignoreGroups && (message.from.endsWith('@g.us') || message.to.endsWith('@g.us'))) {
        return
      }

      if (message.fromMe) return

      if (message.isStatus || message.from === 'status@broadcast' || message.to === 'status@broadcast') {
        return
      }

      const msgId = message.id?._serialized || message.id?.id || message.id
      if (msgId) {
        if (this.processedMessageIds.has(msgId)) return
        this.processedMessageIds.add(msgId)
        if (this.processedMessageIds.size > 1500) {
          const first = this.processedMessageIds.values().next().value
          this.processedMessageIds.delete(first)
        }
      }

      const chatId = message.from
      const text = (message.body || '').trim()
      if (!text) return

      stateKey = `${sessionId}:${chatId}`
      if (this.chatLocks.has(stateKey)) return
      this.chatLocks.add(stateKey)

      this.clearReminder(stateKey)

      if (!this.isWithinBusinessHours(flow.businessHours)) {
        let contactName = ''
        try {
          const contact = await message.getContact()
          contactName = contact.pushname || contact.name || ''
        } catch (_) {}

        const outOfHoursMsg = this.interpolateText(
          flow.businessHours?.outOfHoursMessage || 'Olá! Nosso expediente de atendimento encerrou por hoje. Responderemos assim que retornarmos!',
          contactName,
          chatId
        )

        const lastOutOfHourKey = `outOfHours:${sessionId}:${chatId}`
        const lastSent = this.userStates[lastOutOfHourKey]
        if (!lastSent || (Date.now() - lastSent > 2 * 60 * 60 * 1000)) {
          this.userStates[lastOutOfHourKey] = Date.now()
          await client.sendMessage(chatId, outOfHoursMsg)
        }
        return
      }

      const now = Date.now()
      let userState = this.userStates[stateKey]

      const timeoutMs = (flow.sessionTimeoutMinutes || 30) * 60 * 1000
      if (userState && (now - userState.lastInteraction) > timeoutMs) {
        userState = null
      }

      if (userState && userState.isHandover) {
        const handoverMs = (flow.handoverTimeoutMinutes || 60) * 60 * 1000
        if (now - userState.lastInteraction < handoverMs) {
          if (text.toLowerCase() === (flow.resetKeyword || 'menu').toLowerCase() || text === '0') {
            // Permite resetar
          } else {
            return
          }
        } else {
          userState = null
        }
      }

      let contactName = ''
      try {
        const contact = await message.getContact()
        contactName = contact.pushname || contact.name || ''
      } catch (_) {}

      const steps = flow.steps || []
      const initialStep = steps.find(s => s.isInitial) || steps[0]
      if (!initialStep) return

      let nextStep = null
      let isInvalidOption = false
      let customValidationError = null
      let aiDirectReply = null
      const currentVars = (userState && userState.variables) ? { ...userState.variables } : {}
      const currentAiHistory = (userState && Array.isArray(userState.aiHistory)) ? [...userState.aiHistory] : []

      const isResetCmd = text.toLowerCase() === (flow.resetKeyword || 'menu').toLowerCase() || (userState && text === '0')
      if (!userState || isResetCmd) {
        const kwStep = !isResetCmd ? this.matchKeywordStep(steps, text) : null
        nextStep = kwStep || initialStep
        this.userStates[stateKey] = {
          stepId: nextStep.id,
          lastInteraction: now,
          isHandover: !!nextStep.isHandover,
          reminderSent: false,
          variables: isResetCmd ? {} : currentVars,
          aiHistory: isResetCmd ? [] : currentAiHistory
        }
        this.saveUserStates(stateKey)
      } else {
        const currentStep = steps.find(s => s.id === userState.stepId) || initialStep

        // Modo Etapa de Conversa Livre com IA
        if (currentStep.isAiStep && flow.ai && flow.ai.enabled && flow.ai.apiKey) {
          const kwStep = this.matchKeywordStep(steps, text)
          if (kwStep && kwStep.id !== currentStep.id) {
            nextStep = kwStep
            this.userStates[stateKey] = {
              stepId: nextStep.id,
              lastInteraction: now,
              isHandover: !!nextStep.isHandover,
              reminderSent: false,
              variables: currentVars,
              aiHistory: currentAiHistory
            }
            this.saveUserStates(stateKey)
          } else {
            aiDirectReply = await aiService.generateReply({
              provider: flow.ai.provider,
              apiKey: flow.ai.apiKey,
              model: flow.ai.model,
              systemPrompt: currentStep.aiPrompt || flow.ai.systemPrompt,
              history: currentAiHistory,
              userMessage: text,
              contactName,
              variables: currentVars
            })
            nextStep = currentStep
            if (aiDirectReply) {
              const maxHist = Math.max(2, parseInt(flow.ai.maxHistory, 10) || 8)
              currentAiHistory.push({ role: 'user', content: text }, { role: 'assistant', content: aiDirectReply })
              while (currentAiHistory.length > maxHist * 2) currentAiHistory.shift()
            }
            this.userStates[stateKey] = {
              ...this.userStates[stateKey],
              lastInteraction: now,
              reminderSent: false,
              aiHistory: currentAiHistory
            }
            this.saveUserStates(stateKey)
          }
        } else if (currentStep.input && currentStep.input.enabled && currentStep.input.variable) {
          // Modo Captura de Variável (input)
          const check = this.validateInputValue(text, currentStep.input.validation || 'text')
          if (check.valid) {
            currentVars[currentStep.input.variable] = check.value
            nextStep = steps.find(s => s.id === currentStep.input.nextStepId) || initialStep
            this.userStates[stateKey] = {
              stepId: nextStep.id,
              lastInteraction: now,
              isHandover: !!nextStep.isHandover,
              reminderSent: false,
              variables: currentVars,
              aiHistory: currentAiHistory
            }
            this.saveUserStates(stateKey)
          } else {
            isInvalidOption = true
            customValidationError = currentStep.input.errorMessage || 'Valor inválido. Por favor, tente novamente:'
            nextStep = currentStep
            this.userStates[stateKey].lastInteraction = now
            this.userStates[stateKey].reminderSent = false
            this.saveUserStates(stateKey)
          }
        } else {
          // Modo Menu / Opções + Fallback por Palavra-Chave ou IA
          const options = currentStep.options || []
          const chosen = this.matchOption(options, text)
          const kwStep = !chosen ? this.matchKeywordStep(steps, text) : null

          if (chosen || kwStep) {
            nextStep = chosen ? (steps.find(s => s.id === chosen.nextStepId) || initialStep) : kwStep
            this.userStates[stateKey] = {
              stepId: nextStep.id,
              lastInteraction: now,
              isHandover: !!nextStep.isHandover,
              reminderSent: false,
              variables: currentVars,
              aiHistory: currentAiHistory
            }
            this.saveUserStates(stateKey)
          } else if (flow.ai && flow.ai.enabled && flow.ai.useAsFallback && flow.ai.apiKey) {
            aiDirectReply = await aiService.generateReply({
              provider: flow.ai.provider,
              apiKey: flow.ai.apiKey,
              model: flow.ai.model,
              systemPrompt: flow.ai.systemPrompt,
              history: currentAiHistory,
              userMessage: text,
              contactName,
              variables: currentVars
            })
            nextStep = currentStep
            if (aiDirectReply) {
              const maxHist = Math.max(2, parseInt(flow.ai.maxHistory, 10) || 8)
              currentAiHistory.push({ role: 'user', content: text }, { role: 'assistant', content: aiDirectReply })
              while (currentAiHistory.length > maxHist * 2) currentAiHistory.shift()
              this.userStates[stateKey].aiHistory = currentAiHistory
            } else {
              isInvalidOption = true
            }
            this.userStates[stateKey].lastInteraction = now
            this.userStates[stateKey].reminderSent = false
            this.saveUserStates(stateKey)
          } else {
            isInvalidOption = true
            nextStep = currentStep
            this.userStates[stateKey].lastInteraction = now
            this.userStates[stateKey].reminderSent = false
            this.saveUserStates(stateKey)
          }
        }
      }

      if (nextStep) {
        let activeVars = this.userStates[stateKey]?.variables || {}
        let webhookOverrideMessage = null

        // Executa blocos encadeados automáticos (HTTP -> IA -> Condição/IF) até chegar em um bloco de mensagem
        if (!isInvalidOption && !aiDirectReply && nextStep.type && nextStep.type !== 'message') {
          const chainResult = await runAutoChain(nextStep, steps, {
            sessionId,
            chatId,
            contactName,
            userMessage: text,
            variables: activeVars,
            flowAi: flow.ai
          })
          if (chainResult.finalStep) {
            nextStep = chainResult.finalStep
            activeVars = chainResult.variables
            this.userStates[stateKey].stepId = nextStep.id
            this.userStates[stateKey].isHandover = !!nextStep.isHandover
            this.userStates[stateKey].variables = activeVars
            this.saveUserStates(stateKey)
          }
        }

        // Webhook síncrono (2 vias) opcional em bloco de mensagem: pode retornar variables, nextStepId e/ou message
        if (!isInvalidOption && !aiDirectReply && nextStep.webhookUrl) {
          const whResult = await this.triggerStepWebhook(sessionId, chatId, contactName, nextStep, activeVars, text)
          if (whResult) {
            if (whResult.variables) {
              activeVars = { ...activeVars, ...whResult.variables }
              this.userStates[stateKey].variables = activeVars
              this.saveUserStates(stateKey)
            }
            if (whResult.nextStepId) {
              const redirected = steps.find(s => s.id === whResult.nextStepId)
              if (redirected) {
                nextStep = redirected
                this.userStates[stateKey].stepId = redirected.id
                this.userStates[stateKey].isHandover = !!redirected.isHandover
                this.saveUserStates(stateKey)
              }
            }
            if (whResult.message) {
              webhookOverrideMessage = this.interpolateText(whResult.message, contactName, chatId, activeVars)
            }
          }
        }

        let responseBody = aiDirectReply || webhookOverrideMessage || this.formatStepMessage(nextStep, contactName, chatId, activeVars)
        if (isInvalidOption && !aiDirectReply) {
          const errPrefix = customValidationError || flow.invalidOptionMessage || 'Opção inválida!'
          responseBody = `⚠️ ${errPrefix}\n\n${responseBody}`
        }

        const sendTyping = async (delayMs) => {
          if (flow.simulateTyping !== false) {
            try {
              const chat = await client.getChatById(chatId)
              if (chat && typeof chat.sendStateTyping === 'function') {
                await chat.sendStateTyping()
              }
            } catch (_) {}
          }
          if (delayMs > 0) {
            await new Promise(res => setTimeout(res, delayMs))
          }
        }

        const typingDelay = Math.max(0, (flow.typingDelaySeconds !== undefined ? flow.typingDelaySeconds : 2)) * 1000
        const balloons = this.splitBalloons(responseBody)

        await sendTyping(typingDelay)

        for (let i = 0; i < balloons.length; i++) {
          const part = balloons[i]
          if (i > 0) {
            await sendTyping(800)
          }
          if (i === 0 && !aiDirectReply && this.isSafeMediaUrl(nextStep.mediaUrl)) {
            try {
              const media = await MessageMedia.fromUrl(nextStep.mediaUrl, { unsafeMime: true })
              await client.sendMessage(chatId, media, { caption: part })
            } catch (mediaErr) {
              console.error(`[TypebotManager] Erro ao carregar mídia ${nextStep.mediaUrl}:`, mediaErr.message)
              await client.sendMessage(chatId, part)
            }
          } else {
            await client.sendMessage(chatId, part)
          }
        }

        this.incrementStats(sessionId, nextStep.id, !!nextStep.isHandover)

        this.addLog(sessionId, {
          time: new Date().toISOString(),
          from: chatId.replace('@c.us', ''),
          contactName,
          input: text,
          stepId: nextStep.id,
          stepTitle: nextStep.title,
          isHandover: !!nextStep.isHandover
        })

        this.scheduleReminder(sessionId, chatId, contactName, nextStep, flow, client)
      }
    } catch (error) {
      console.error(`[TypebotManager] Erro ao processar mensagem na sessão ${sessionId}:`, error.message)
    } finally {
      if (stateKey) {
        this.chatLocks.delete(stateKey)
      }
    }
  }

  isSafeMediaUrl(rawUrl) {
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

  incrementStats(sessionId, stepId, isHandover = false) {
    const flow = this.getFlow(sessionId)
    if (!flow.stats) {
      flow.stats = { totalInteractions: 0, handoversTriggered: 0, stepHits: {} }
    }
    flow.stats.totalInteractions = (flow.stats.totalInteractions || 0) + 1
    if (isHandover) {
      flow.stats.handoversTriggered = (flow.stats.handoversTriggered || 0) + 1
    }
    if (!flow.stats.stepHits) {
      flow.stats.stepHits = {}
    }
    flow.stats.stepHits[stepId] = (flow.stats.stepHits[stepId] || 0) + 1
    this.saveSessionFlow(sessionId)
  }

  async simulateStep(sessionId, text, currentStepId = null, contactName = 'Usuário Teste', variables = {}) {
    const flow = this.getFlow(sessionId)
    const steps = flow.steps || []
    const initialStep = steps.find(s => s.isInitial) || steps[0]
    if (!initialStep) {
      return { success: false, message: 'Nenhuma etapa configurada no fluxo.' }
    }

    const cleanText = (text || '').trim()
    const isResetCmd = cleanText.toLowerCase() === (flow.resetKeyword || 'menu').toLowerCase() || cleanText === '0'
    let nextVars = { ...(variables || {}) }

    let nextStep = null
    let isInvalidOption = false
    let customValidationError = null

    if (!currentStepId || isResetCmd) {
      const kwStep = !isResetCmd ? this.matchKeywordStep(steps, cleanText) : null
      nextStep = kwStep || initialStep
    } else {
      const current = steps.find(s => s.id === currentStepId) || initialStep
      if (current.input && current.input.enabled && current.input.variable) {
        const check = this.validateInputValue(cleanText, current.input.validation || 'text')
        if (check.valid) {
          nextVars[current.input.variable] = check.value
          nextStep = steps.find(s => s.id === current.input.nextStepId) || initialStep
        } else {
          isInvalidOption = true
          customValidationError = current.input.errorMessage || 'Valor inválido!'
          nextStep = current
        }
      } else {
        const options = current.options || []
        const chosen = this.matchOption(options, cleanText)
        const kwStep = !chosen ? this.matchKeywordStep(steps, cleanText) : null
        if (chosen) {
          nextStep = steps.find(s => s.id === chosen.nextStepId) || initialStep
        } else if (kwStep) {
          nextStep = kwStep
        } else {
          isInvalidOption = true
          nextStep = current
        }
      }
    }

    if (!isInvalidOption && nextStep && nextStep.type && nextStep.type !== 'message') {
      const chainResult = await runAutoChain(nextStep, steps, {
        sessionId,
        chatId: 'simulator@c.us',
        contactName,
        userMessage: cleanText,
        variables: nextVars,
        flowAi: flow.ai
      })
      if (chainResult.finalStep) {
        nextStep = chainResult.finalStep
        nextVars = chainResult.variables
      }
    }

    let responseBody = this.formatStepMessage(nextStep, contactName, '', nextVars)
    if (isInvalidOption) {
      responseBody = `⚠️ ${customValidationError || flow.invalidOptionMessage || 'Opção inválida!'}\n\n${responseBody}`
    }

    return {
      success: true,
      stepId: nextStep.id,
      stepTitle: nextStep.title,
      isHandover: !!nextStep.isHandover,
      mediaUrl: nextStep.mediaUrl || '',
      response: responseBody,
      balloons: this.splitBalloons(responseBody),
      variables: nextVars,
      options: nextStep.options || []
    }
  }

  addLog(sessionId, logEntry) {
    if (!sessionId) return
    try {
      const createdAt = logEntry.timestamp || logEntry.time || new Date().toISOString()
      run(`
        INSERT INTO session_logs (sessionId, logEntry, createdAt)
        VALUES (?, ?, ?)
      `, [sessionId, JSON.stringify(logEntry), createdAt]).catch(err => {
        console.error(`[TypebotManager] Erro ao persistir log no SQLite para ${sessionId}:`, err.message)
      })

      if (this.flows[sessionId]) {
        if (!this.flows[sessionId].logs) {
          this.flows[sessionId].logs = []
        }
        this.flows[sessionId].logs.unshift(logEntry)
        if (this.flows[sessionId].logs.length > 20) {
          this.flows[sessionId].logs.pop()
        }
      }
    } catch (err) {
      console.error(`[TypebotManager] Erro ao gravar log para ${sessionId}:`, err.message)
    }
  }
}

module.exports = new TypebotManager()
