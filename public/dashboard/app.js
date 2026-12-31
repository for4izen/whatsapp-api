// WhatsApp Session Manager Frontend Engine
let currentApiKey = localStorage.getItem('wa_api_key') || ''
let currentAuth = null
let qrPollingInterval = null
let currentQrSessionId = null

document.addEventListener('DOMContentLoaded', () => {
  const apiKeyInput = document.getElementById('apiKeyInput')
  if (currentApiKey) {
    apiKeyInput.value = currentApiKey
  }

  // Setup Event Listeners
  document.getElementById('saveKeyBtn').addEventListener('click', () => {
    saveApiKey()
  })

  apiKeyInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      saveApiKey()
    }
  })

  document.getElementById('refreshBtn').addEventListener('click', loadSessions)
  document.getElementById('newSessionBtn').addEventListener('click', openNewSessionModal)
  document.getElementById('cleanInactiveBtn').addEventListener('click', terminateInactive)

  document.getElementById('newSessionForm').addEventListener('submit', async (e) => {
    e.preventDefault()
    const input = document.getElementById('sessionIdInput')
    let sessionId = input.value.trim()
    // Higienizar automaticamente: converte para minúsculas, remove acentos e substitui espaços por hífens
    sessionId = sessionId
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, '-')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .toLowerCase()

    if (!sessionId) {
      showToast('Por favor, informe um identificador válido para a instância.')
      input.focus()
      return
    }
    closeModal('newSessionModal')
    await startAndConnectSession(sessionId)
  })

  // Initial Fetch if key exists or check server
  if (!currentApiKey) {
    promptForApiKey()
  } else {
    loadAuthInfo().then(() => loadSessions())
  }

  // Background Auto-Refresh every 12 seconds
  setInterval(() => {
    if (!document.getElementById('qrModal').classList.contains('hidden')) return
    if (currentApiKey) {
      loadSessions(true)
    }
  }, 12000)
})
let activeTab = 'sessions'
function switchMainTab(tab) {
  activeTab = tab
  const btnSessions = document.getElementById('tabBtnSessions')
  const btnKeys = document.getElementById('tabBtnKeys')
  const btnDocs = document.getElementById('tabBtnDocs')

  const viewSessions = document.getElementById('viewSessions')
  const viewInstanceFlow = document.getElementById('viewInstanceFlow')
  const viewKeys = document.getElementById('viewKeys')
  const viewDocs = document.getElementById('viewDocs')

  if (btnSessions) btnSessions.classList.remove('active')
  if (btnKeys) btnKeys.classList.remove('active')
  if (btnDocs) btnDocs.classList.remove('active')

  if (viewSessions) viewSessions.classList.add('hidden')
  if (viewInstanceFlow) viewInstanceFlow.classList.add('hidden')
  if (viewKeys) viewKeys.classList.add('hidden')
  if (viewDocs) viewDocs.classList.add('hidden')

  if (tab === 'sessions') {
    if (btnSessions) btnSessions.classList.add('active')
    if (viewSessions) viewSessions.classList.remove('hidden')
    loadSessions()
  } else if (tab === 'instance-flow') {
    if (viewInstanceFlow) viewInstanceFlow.classList.remove('hidden')
  } else if (tab === 'keys') {
    if (btnKeys) btnKeys.classList.add('active')
    if (viewKeys) viewKeys.classList.remove('hidden')
    loadApiKeys()
  } else if (tab === 'docs') {
    if (btnDocs) btnDocs.classList.add('active')
    if (viewDocs) viewDocs.classList.remove('hidden')
    initDocsTab()
  }
}

function initDocsTab() {
  const host = window.location.origin
  const baseEl = document.getElementById('docsBaseUrlText')
  if (baseEl) baseEl.textContent = host

  const frame = document.getElementById('swaggerFrame')
  if (frame && (!frame.src || frame.src.endsWith('/api-docs') === false)) {
    frame.src = '/api-docs'
  }
}

function reloadDocsFrame() {
  const frame = document.getElementById('swaggerFrame')
  if (frame) {
    frame.src = '/api-docs?t=' + Date.now()
    showToast('Swagger recarregado com sucesso!', 'info', 1500)
  }
}







function saveApiKey() {
  const apiKeyInput = document.getElementById('apiKeyInput')
  const val = apiKeyInput.value.trim()
  currentApiKey = val
  localStorage.setItem('wa_api_key', val)
  showToast('Chave de API salva!')
  loadAuthInfo().then(() => loadSessions())
}

async function loadAuthInfo() {
  try {
    const res = await apiRequest('/auth/me')
    const json = await res.json()
    if (res.ok && json.success) {
      currentAuth = json.auth
      const isAdmin = currentAuth && currentAuth.role === 'admin'
      const tabBtnKeys = document.getElementById('tabBtnKeys')
      const cleanInactiveBtn = document.getElementById('cleanInactiveBtn')
      if (tabBtnKeys) tabBtnKeys.classList.toggle('hidden', !isAdmin)
      if (cleanInactiveBtn) cleanInactiveBtn.classList.toggle('hidden', !isAdmin)
      if (!isAdmin && activeTab === 'keys') {
        switchMainTab('sessions')
      }
    }
  } catch (_) {
    currentAuth = null
  }
}

let cachedApiKeys = []

async function loadApiKeys() {
  const tbody = document.getElementById('apiKeysTableBody')
  if (!tbody) return
  try {
    const res = await apiRequest('/admin/keys')
    const json = await res.json()
    if (!res.ok || !json.success) {
      tbody.innerHTML = '<tr><td colspan="8" style="padding:1.5rem; text-align:center; color:#f87171;">Sem permissão ou erro ao carregar chaves.</td></tr>'
      return
    }
    const keys = json.data || []
    cachedApiKeys = keys
    if (keys.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" style="padding:1.5rem; text-align:center; color:var(--text-muted);">Nenhuma API Key de usuário cadastrada ainda.</td></tr>'
      return
    }
    tbody.innerHTML = keys.map(k => {
      const lastUsed = k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString('pt-BR') : 'Nunca'
      const fmtLim = (v) => (v === 0 ? '∞' : v)
      const limitsText = `${fmtLim(k.rateLimitPerMinute)} / ${fmtLim(k.rateLimitPerHour)} / ${fmtLim(k.rateLimitPerDay)} / ${fmtLim(k.rateLimitPerWeek)}`
      return `
        <tr style="border-bottom: 1px solid var(--border-color);">
          <td style="padding: 0.65rem; font-weight: 600;">${escapeHtml(k.name)}</td>
          <td style="padding: 0.65rem; color: var(--text-muted);">${escapeHtml(k.email)}</td>
          <td style="padding: 0.65rem;"><code style="font-family:var(--font-mono); font-size:0.8rem;">${escapeHtml(k.keyPrefix)}</code></td>
          <td style="padding: 0.65rem;">${k.instancesCount || 0} / ${k.maxInstances}</td>
          <td style="padding: 0.65rem; font-size:0.78rem; color:var(--text-muted);">${limitsText}</td>
          <td style="padding: 0.65rem;">
            <select onchange="changeApiKeyStatus(${k.id}, this.value)" style="padding:0.3rem 0.5rem; border-radius:6px; background:rgba(0,0,0,0.3); color:var(--text-primary); border:1px solid var(--border-color);">
              <option value="ACTIVE" ${k.status === 'ACTIVE' ? 'selected' : ''}>ACTIVE</option>
              <option value="SUSPENDED" ${k.status === 'SUSPENDED' ? 'selected' : ''}>SUSPENDED</option>
              <option value="REVOKED" ${k.status === 'REVOKED' ? 'selected' : ''}>REVOKED</option>
            </select>
          </td>
          <td style="padding: 0.65rem; font-size:0.8rem; color:var(--text-muted);">${lastUsed}</td>
          <td style="padding: 0.65rem; text-align:right; white-space:nowrap;">
            <button class="btn btn-secondary btn-sm" onclick="openEditApiKeyModal(${k.id})" title="Editar usuário e limites">✏️ Editar</button>
            <button class="btn btn-secondary btn-sm" onclick="rotateApiKeyById(${k.id})" title="Gerar nova chave">🔄 Rotacionar</button>
            <button class="btn btn-danger btn-sm" onclick="deleteApiKeyById(${k.id}, '${escapeHtml(k.name)}')" title="Remover">🗑️</button>
          </td>
        </tr>
      `
    }).join('')
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="7" style="padding:1.5rem; text-align:center; color:#f87171;">Erro ao carregar API Keys.</td></tr>'
  }
}

function openCreateApiKeyModal() {
  const form = document.getElementById('createApiKeyForm')
  if (form) form.reset()
  const maxEl = document.getElementById('newKeyMaxInstances')
  if (maxEl) maxEl.value = '1'
  const modal = document.getElementById('createApiKeyModal')
  if (modal) modal.classList.remove('hidden')
  const nameEl = document.getElementById('newKeyName')
  if (nameEl) nameEl.focus()
}

async function createApiKeyFromForm() {
  const name = document.getElementById('newKeyName').value.trim()
  const email = document.getElementById('newKeyEmail').value.trim()
  const maxInstances = parseInt(document.getElementById('newKeyMaxInstances').value, 10) || 1
  const rateLimitPerMinute = parseInt(document.getElementById('newKeyRlMin').value, 10)
  const rateLimitPerHour = parseInt(document.getElementById('newKeyRlHour').value, 10)
  const rateLimitPerDay = parseInt(document.getElementById('newKeyRlDay').value, 10)
  const rateLimitPerWeek = parseInt(document.getElementById('newKeyRlWeek').value, 10)
  try {
    const res = await apiRequest('/admin/keys', {
      method: 'POST',
      body: JSON.stringify({
        name,
        email,
        maxInstances,
        rateLimitPerMinute,
        rateLimitPerHour,
        rateLimitPerDay,
        rateLimitPerWeek
      })
    })
    const json = await res.json()
    if (!res.ok || !json.success) {
      showToast(json.error || 'Erro ao criar API Key', 'error')
      return
    }
    document.getElementById('createApiKeyForm').reset()
    document.getElementById('newKeyMaxInstances').value = '1'
    closeModal('createApiKeyModal')
    showGeneratedApiKey(json.data.apiKey)
    showToast('API Key criada com sucesso!')
    loadApiKeys()
  } catch (err) {
    showToast('Erro ao criar API Key', 'error')
  }
}

function showGeneratedApiKey(plainKey) {
  const banner = document.getElementById('generatedKeyBanner')
  const valEl = document.getElementById('generatedKeyValue')
  if (banner && valEl) {
    valEl.textContent = plainKey
    banner.classList.remove('hidden')
  }
}

function copyGeneratedApiKey() {
  const valEl = document.getElementById('generatedKeyValue')
  if (!valEl || !valEl.textContent) return
  navigator.clipboard.writeText(valEl.textContent).then(() => {
    showToast('API Key copiada para a área de transferência!')
  })
}

function openEditApiKeyModal(id) {
  const key = cachedApiKeys.find(k => k.id === id)
  if (!key) return
  document.getElementById('editKeyId').value = key.id
  document.getElementById('editKeyName').value = key.name || ''
  document.getElementById('editKeyEmail').value = key.email || ''
  document.getElementById('editKeyMaxInstances').value = key.maxInstances || 1
  document.getElementById('editKeyRlMin').value = key.rateLimitPerMinute ?? 60
  document.getElementById('editKeyRlHour').value = key.rateLimitPerHour ?? 1000
  document.getElementById('editKeyRlDay').value = key.rateLimitPerDay ?? 5000
  document.getElementById('editKeyRlWeek').value = key.rateLimitPerWeek ?? 25000
  const modal = document.getElementById('editApiKeyModal')
  if (modal) modal.classList.remove('hidden')
}

async function saveEditedApiKey() {
  const id = parseInt(document.getElementById('editKeyId').value, 10)
  if (!id) return
  const payload = {
    name: document.getElementById('editKeyName').value.trim(),
    email: document.getElementById('editKeyEmail').value.trim(),
    maxInstances: parseInt(document.getElementById('editKeyMaxInstances').value, 10) || 1,
    rateLimitPerMinute: parseInt(document.getElementById('editKeyRlMin').value, 10),
    rateLimitPerHour: parseInt(document.getElementById('editKeyRlHour').value, 10),
    rateLimitPerDay: parseInt(document.getElementById('editKeyRlDay').value, 10),
    rateLimitPerWeek: parseInt(document.getElementById('editKeyRlWeek').value, 10)
  }
  try {
    const res = await apiRequest(`/admin/keys/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    })
    const json = await res.json()
    if (!res.ok || !json.success) {
      showToast(json.error || 'Erro ao atualizar usuário', 'error')
      return
    }
    closeModal('editApiKeyModal')
    showToast('Usuário e limites atualizados com sucesso!')
    loadApiKeys()
  } catch (_) {
    showToast('Erro ao atualizar usuário', 'error')
  }
}

async function changeApiKeyStatus(id, status) {
  try {
    const res = await apiRequest(`/admin/keys/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    })
    const json = await res.json()
    if (!res.ok || !json.success) {
      showToast(json.error || 'Erro ao atualizar status', 'error')
      loadApiKeys()
      return
    }
    showToast(`Status alterado para ${status}`)
  } catch (_) {
    showToast('Erro ao atualizar status', 'error')
  }
}

async function rotateApiKeyById(id) {
  if (!confirm('Rotacionar esta API Key? A chave anterior deixará de funcionar imediatamente.')) return
  try {
    const res = await apiRequest(`/admin/keys/${id}/rotate`, { method: 'POST' })
    const json = await res.json()
    if (!res.ok || !json.success) {
      showToast(json.error || 'Erro ao rotacionar chave', 'error')
      return
    }
    showGeneratedApiKey(json.data.apiKey)
    showToast('Chave rotacionada com sucesso!')
    loadApiKeys()
  } catch (_) {
    showToast('Erro ao rotacionar chave', 'error')
  }
}

async function deleteApiKeyById(id, name) {
  if (!confirm(`Remover permanentemente a API Key de "${name}"?`)) return
  try {
    const res = await apiRequest(`/admin/keys/${id}`, { method: 'DELETE' })
    const json = await res.json()
    if (!res.ok || !json.success) {
      showToast(json.error || 'Erro ao remover chave', 'error')
      return
    }
    showToast('API Key removida!')
    loadApiKeys()
  } catch (_) {
    showToast('Erro ao remover chave', 'error')
  }
}

async function downloadAdminBackup() {
  try {
    const res = await apiRequest('/admin/backup')
    const json = await res.json()
    if (!res.ok || !json.success) {
      showToast(json.error || 'Erro ao gerar backup', 'error')
      return
    }
    const blob = new Blob([JSON.stringify(json.backup, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `whatsapp-api-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    showToast('Backup completo baixado com sucesso!')
  } catch (_) {
    showToast('Erro ao baixar backup', 'error')
  }
}

async function restoreAdminBackup(event) {
  const file = event.target.files && event.target.files[0]
  if (!file) return
  try {
    const text = await file.text()
    const parsed = JSON.parse(text)
    if (!confirm('Restaurar instâncias e fluxos de chatbot a partir deste backup?')) return
    const res = await apiRequest('/admin/backup/restore', {
      method: 'POST',
      body: JSON.stringify({ backup: parsed })
    })
    const json = await res.json()
    if (!res.ok || !json.success) {
      showToast(json.error || 'Erro ao restaurar backup', 'error')
      return
    }
    showToast(json.message || 'Backup restaurado com sucesso!')
    loadSessions()
  } catch (_) {
    showToast('Arquivo de backup inválido', 'error')
  } finally {
    event.target.value = ''
  }
}

function promptForApiKey() {
  const keyWrapper = document.querySelector('.api-key-wrapper')
  if (keyWrapper) {
    keyWrapper.style.boxShadow = '0 0 0 2px #ef4444'
    setTimeout(() => {
      keyWrapper.style.boxShadow = ''
    }, 4000)
  }
  showToast('Informe a sua Chave de API no topo e clique em Salvar.', 5000)
}

// Custom Fetch with API Key header
async function apiRequest(url, options = {}) {
  // Always check input if local variable was not updated
  const apiKeyInput = document.getElementById('apiKeyInput')
  if (apiKeyInput && apiKeyInput.value.trim() && !currentApiKey) {
    currentApiKey = apiKeyInput.value.trim()
    localStorage.setItem('wa_api_key', currentApiKey)
  }

  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  }

  if (currentApiKey) {
    headers['x-api-key'] = currentApiKey
  }

  const response = await fetch(url, { ...options, headers })
  if (response.status === 403) {
    promptForApiKey()
    throw new Error('Forbidden: Chave de API incorreta ou ausente')
  }

  return response
}

// Toast Notification System
function showToast(message, type = 'success', duration = 3500) {
  const container = document.getElementById('toastContainer')
  if (!container) return

  const item = document.createElement('div')
  item.className = `toast-item toast-${type}`

  let icon = '✓'
  if (type === 'error') icon = '✕'
  else if (type === 'warning') icon = '⚠️'
  else if (type === 'info') icon = 'ℹ️'

  item.innerHTML = `
    <span class="toast-icon">${icon}</span>
    <span class="toast-text">${escapeHtml(message)}</span>
  `

  container.appendChild(item)

  setTimeout(() => {
    item.style.opacity = '0'
    item.style.transform = 'translateY(10px)'
    setTimeout(() => {
      item.remove()
    }, 200)
  }, duration)
}

// Custom Confirm Modal (Retorna Promise<boolean> - Substitui window.confirm e alert)
function showConfirmModal({ title = 'Confirmar Ação', message = 'Deseja realmente continuar?', isDanger = false, okText = 'Confirmar', cancelText = 'Cancelar', icon = '⚠️' }) {
  return new Promise((resolve) => {
    const modal = document.getElementById('customConfirmModal')
    const titleEl = document.getElementById('confirmTitle')
    const msgEl = document.getElementById('confirmMessage')
    const btnOk = document.getElementById('confirmBtnOk')
    const btnCancel = document.getElementById('confirmBtnCancel')
    const iconWrap = document.getElementById('confirmIconWrap')
    const iconEl = document.getElementById('confirmIcon')

    titleEl.textContent = title
    msgEl.textContent = message
    iconEl.textContent = icon
    btnOk.textContent = okText
    btnCancel.textContent = cancelText

    if (isDanger) {
      iconWrap.classList.add('danger')
      btnOk.className = 'btn btn-danger-outline'
    } else {
      iconWrap.classList.remove('danger')
      btnOk.className = 'btn btn-primary'
    }

    modal.classList.remove('hidden')

    const cleanup = () => {
      modal.classList.add('hidden')
      btnOk.removeEventListener('click', onOk)
      btnCancel.removeEventListener('click', onCancel)
    }

    const onOk = () => {
      cleanup()
      resolve(true)
    }

    const onCancel = () => {
      cleanup()
      resolve(false)
    }

    btnOk.addEventListener('click', onOk)
    btnCancel.addEventListener('click', onCancel)
  })
}

// Modal Handlers
function setSessionIdSuggestion(suggestion) {
  const input = document.getElementById('sessionIdInput')
  if (input) {
    input.value = suggestion
    input.focus()
  }
}

function openNewSessionModal() {
  const input = document.getElementById('sessionIdInput')
  if (input) {
    input.value = ''
    // Auto-formatação em tempo real para ajudar o usuário
    input.oninput = () => {
      const start = input.selectionStart
      const original = input.value
      const sanitized = original
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, '-')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .toLowerCase()
      if (original !== sanitized) {
        input.value = sanitized
        input.setSelectionRange(start, start)
      }
    }
  }
  document.getElementById('newSessionModal').classList.remove('hidden')
  setTimeout(() => { if (input) input.focus() }, 50)
}

function closeModal(modalId) {
  document.getElementById(modalId).classList.add('hidden')
}

function closeQrModal() {
  if (qrPollingInterval) {
    clearInterval(qrPollingInterval)
    qrPollingInterval = null
  }
  currentQrSessionId = null
  document.getElementById('qrModal').classList.add('hidden')
  loadSessions()
}

let cachedSessions = []

// Load and Render Sessions
async function loadSessions(isBackground = false) {
  try {
    const res = await apiRequest('/session/list')
    const json = await res.json()
    const sessions = json.data || []
    cachedSessions = sessions

    renderStats(sessions)
    renderGrid(sessions)
  } catch (err) {
    if (!isBackground) {
      console.error('Error fetching sessions:', err)
    }
  }
}


// Render Stats Cards
function renderStats(sessions) {
  const total = sessions.length
  const connected = sessions.filter(s => s.status === 'CONNECTED').length
  const waiting = sessions.filter(s => s.status === 'WAITING_QR').length
  const inactive = sessions.filter(s => s.status === 'STOPPED' || s.status === 'ERROR').length

  document.getElementById('totalSessionsCount').textContent = total
  document.getElementById('connectedSessionsCount').textContent = connected
  document.getElementById('qrSessionsCount').textContent = waiting
  document.getElementById('inactiveSessionsCount').textContent = inactive
}

// Render Cards Grid
function filterSessionsGrid(query) {
  const q = (query || '').toLowerCase().trim()
  if (!q) {
    renderGrid(cachedSessions)
    return
  }
  const filtered = cachedSessions.filter(s => {
    const idMatches = s.sessionId.toLowerCase().includes(q)
    const numMatches = s.user && s.user.wid && s.user.wid.includes(q)
    const nameMatches = s.user && s.user.pushname && s.user.pushname.toLowerCase().includes(q)
    return idMatches || numMatches || nameMatches
  })
  renderGrid(filtered)
}

function renderGrid(sessions) {
  const grid = document.getElementById('sessionsGrid')
  const empty = document.getElementById('emptyState')

  if (!sessions || sessions.length === 0) {
    grid.innerHTML = ''
    empty.classList.remove('hidden')
    return
  }


  empty.classList.add('hidden')
  grid.innerHTML = sessions.map(session => {
    let statusClass = ''
    let badgeHtml = ''
    let actionButtons = ''

    if (session.status === 'CONNECTED') {
      statusClass = 'status-connected'
      badgeHtml = `<span class="badge badge-connected"><span class="badge-dot"></span> Conectado</span>`
      actionButtons = `
        <button class="btn btn-primary btn-sm" onclick="openInstanceFlowPage('${session.sessionId}')" title="Gerenciar Árvore de Atendimento e Chatbot desta instância">
          <span>🤖 Gerenciar Chatbot</span>
        </button>
        <button class="btn btn-secondary btn-sm" onclick="restartSession('${session.sessionId}')" title="Reiniciar Sessão">
          <span>🔄</span>
        </button>
        <button class="btn btn-danger-outline btn-sm" onclick="disconnectSession('${session.sessionId}')" title="Desconectar WhatsApp">
          <span>🔌 Desconectar</span>
        </button>
      `
    } else if (session.status === 'WAITING_QR') {
      statusClass = 'status-waiting'
      badgeHtml = `<span class="badge badge-waiting"><span class="badge-dot"></span> QR Code</span>`
      actionButtons = `
        <button class="btn btn-primary btn-sm" onclick="openQrModal('${session.sessionId}')">
          <span>📱 Escanear QR</span>
        </button>
        <button class="btn btn-secondary btn-sm" onclick="openInstanceFlowPage('${session.sessionId}')" title="Configurar fluxo do Chatbot">
          <span>🤖 Fluxo</span>
        </button>
        <button class="btn btn-danger-outline btn-sm" onclick="disconnectSession('${session.sessionId}')">
          <span>Parar</span>
        </button>
      `
    } else if (session.status === 'INITIALIZING') {
      badgeHtml = `<span class="badge badge-init"><span class="badge-dot"></span> Inicializando</span>`
      actionButtons = `
        <button class="btn btn-secondary btn-sm" onclick="openQrModal('${session.sessionId}')">
          <span>Ver QR Code</span>
        </button>
        <button class="btn btn-secondary btn-sm" onclick="openInstanceFlowPage('${session.sessionId}')">
          <span>🤖 Fluxo</span>
        </button>
      `
    } else {
      badgeHtml = `<span class="badge badge-stopped"><span class="badge-dot"></span> Inativa</span>`
      actionButtons = `
        <button class="btn btn-primary btn-sm" onclick="startAndConnectSession('${session.sessionId}')">
          <span>⚡ Conectar</span>
        </button>
        <button class="btn btn-secondary btn-sm" onclick="openInstanceFlowPage('${session.sessionId}')" title="Configurar fluxo antes de conectar">
          <span>🤖 Fluxo</span>
        </button>
        <button class="btn btn-danger-outline btn-sm" onclick="deleteSessionFolderData('${session.sessionId}')">
          <span>🗑️</span>
        </button>
      `
    }

    const numberDisplay = session.user && session.user.wid ? session.user.wid.replace('@c.us', '') : 'Não conectado'
    const nameDisplay = session.user && session.user.pushname ? session.user.pushname : 'Dispositivo'

    return `
      <div class="session-card ${statusClass}">
        <div>
          <div class="card-top">
            <div class="session-title-wrap">
              <div class="session-avatar">
                ${session.isConnected ? '🟢' : '💬'}
              </div>
              <div>
                <h3 class="session-name">${session.sessionId}</h3>
                <span class="session-sub">${nameDisplay}</span>
              </div>
            </div>
            ${badgeHtml}
          </div>

          <div class="card-details">
            <div class="detail-row">
              <span class="detail-label">WhatsApp:</span>
              <span class="detail-value">${numberDisplay}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Processo:</span>
              <span class="detail-value">${session.inMemory ? 'Em Memória' : 'Disco'}</span>
            </div>
            ${session.ownerName ? `
            <div class="detail-row">
              <span class="detail-label">Usuário:</span>
              <span class="detail-value" style="color: var(--wa-green);">👤 ${escapeHtml(session.ownerName)}</span>
            </div>` : ''}
          </div>
        </div>

        <div class="card-actions">
          ${actionButtons}
        </div>
      </div>
    `
  }).join('')
}

// Start Session and open QR code immediately
async function startAndConnectSession(sessionId) {
  showToast(`Iniciando instância ${sessionId}...`)
  try {
    const res = await apiRequest(`/session/start/${sessionId}`, { method: 'POST' })
    const json = await res.json()
    if (!json.success && json.message && !json.message.includes('already exists')) {
      showToast(`Erro ao iniciar: ${json.message}`)
      return
    }
    openQrModal(sessionId)
  } catch (err) {
    showToast('Falha ao iniciar sessão.')
  }
}

// Open QR Modal and start reactive polling
function openQrModal(sessionId) {
  currentQrSessionId = sessionId
  document.getElementById('qrModalSessionName').textContent = `Sessão: ${sessionId}`
  document.getElementById('qrModal').classList.remove('hidden')
  document.getElementById('qrImage').classList.add('hidden')
  document.getElementById('qrSpinner').classList.remove('hidden')
  document.getElementById('qrSuccessAlert').classList.add('hidden')
  document.getElementById('qrStatusText').textContent = 'Gerando QR Code...'

  if (qrPollingInterval) clearInterval(qrPollingInterval)

  // Fast polling for QR code and Status
  checkQrStatus(sessionId)
  qrPollingInterval = setInterval(() => checkQrStatus(sessionId), 2500)
}

async function checkQrStatus(sessionId) {
  if (currentQrSessionId !== sessionId) return

  try {
    // 1. Check if it got connected
    const statusRes = await apiRequest(`/session/status/${sessionId}`)
    const statusData = await statusRes.json()

    if (statusData.state === 'CONNECTED' || statusData.success === true) {
      clearInterval(qrPollingInterval)
      document.getElementById('qrSpinner').classList.add('hidden')
      document.getElementById('qrImage').classList.add('hidden')
      document.getElementById('qrSuccessAlert').classList.remove('hidden')
      document.getElementById('qrStatusText').textContent = 'Conectado com sucesso!'
      showToast(`WhatsApp conectado para ${sessionId}!`)
      setTimeout(() => {
        closeQrModal()
      }, 2000)
      return
    }

    // 2. Load QR Image with cache busting
    const qrRes = await apiRequest(`/session/qr/${sessionId}`)
    const qrData = await qrRes.json()

    if (qrData.success && qrData.qr) {
      const qrImg = document.getElementById('qrImage')
      qrImg.src = `/session/qr/${sessionId}/image?t=${Date.now()}`
      if (currentApiKey) {
        // Fetch via blob if apiKey needed for images
        fetchWithAuthImage(sessionId, qrImg)
      } else {
        qrImg.classList.remove('hidden')
        document.getElementById('qrSpinner').classList.add('hidden')
      }
      document.getElementById('qrStatusText').textContent = 'Aponte a câmera do WhatsApp para escanear'
    } else {
      document.getElementById('qrStatusText').textContent = 'Aguardando inicialização do navegador...'
    }
  } catch (err) {
    console.error('Error polling QR:', err)
  }
}

// Fetch QR Code Image with Auth headers
async function fetchWithAuthImage(sessionId, imgElement) {
  try {
    const res = await apiRequest(`/session/qr/${sessionId}/image?t=${Date.now()}`)
    if (res.ok) {
      const blob = await res.blob()
      imgElement.src = URL.createObjectURL(blob)
      imgElement.classList.remove('hidden')
      document.getElementById('qrSpinner').classList.add('hidden')
    }
  } catch (e) {
    console.error(e)
  }
}

// Disconnect Session (Logout)
async function disconnectSession(sessionId) {
  const confirmed = await showConfirmModal({
    title: 'Desconectar WhatsApp',
    message: `Deseja realmente desconectar e deslogar a sessão "${sessionId}"?`,
    isDanger: true,
    okText: 'Sim, Desconectar',
    icon: '🔌'
  })
  if (!confirmed) return

  showToast(`Desconectando ${sessionId}...`, 'info')
  try {
    const res = await apiRequest(`/session/terminate/${sessionId}`, { method: 'POST' })
    const json = await res.json()
    showToast(json.message || 'Sessão finalizada.', 'success')
    loadSessions()
  } catch (err) {
    showToast('Erro ao desconectar sessão.', 'error')
  }
}

// Restart Session
async function restartSession(sessionId) {
  showToast(`Reiniciando ${sessionId}...`, 'info')
  try {
    const res = await apiRequest(`/session/restart/${sessionId}`, { method: 'POST' })
    const json = await res.json()
    showToast(json.message || 'Sessão reiniciada.', 'success')
    loadSessions()
  } catch (err) {
    showToast('Erro ao reiniciar sessão.', 'error')
  }
}

// Delete residual session files
async function deleteSessionFolderData(sessionId) {
  const confirmed = await showConfirmModal({
    title: 'Excluir Arquivos da Sessão',
    message: `Excluir permanentemente os arquivos locais da sessão "${sessionId}"?`,
    isDanger: true,
    okText: 'Sim, Excluir',
    icon: '🗑️'
  })
  if (!confirmed) return

  showToast(`Excluindo ${sessionId}...`, 'info')
  try {
    const res = await apiRequest(`/session/terminate/${sessionId}`, { method: 'POST' })
    const json = await res.json()
    showToast(json.message || 'Sessão excluída.', 'success')
    loadSessions()
  } catch (err) {
    showToast('Erro ao excluir sessão.', 'error')
  }
}

// Terminate inactive sessions
async function terminateInactive() {
  const confirmed = await showConfirmModal({
    title: 'Limpar Instâncias Inativas',
    message: 'Deseja limpar e encerrar todas as sessões inativas ou com erro?',
    isDanger: true,
    okText: 'Limpar Inativas',
    icon: '🧹'
  })
  if (!confirmed) return

  showToast('Limpando instâncias inativas...', 'info')
  try {
    const res = await apiRequest('/session/terminateInactive', { method: 'POST' })
    const json = await res.json()
    showToast(json.message || 'Limpeza concluída.', 'success')
    loadSessions()
  } catch (err) {
    showToast('Erro ao limpar inativas.', 'error')
  }
}









function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function escapeHtml(text) {
  if (!text) return ''
  return text.replace(/[&<>"']/g, function(m) {
    return {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    }[m]
  })
}

/* ==========================================================================
   MODULE: INSTANCE FLOW & CHATBOT MANAGER (PAGE VIEW)
   ========================================================================== */

let currentTypebotConfig = null
let currentTypebotSessionId = ''

async function openInstanceFlowPage(sessionId) {
  currentTypebotSessionId = sessionId
  switchMainTab('instance-flow')

  const titleEl = document.getElementById('instancePageSessionName')
  if (titleEl) titleEl.textContent = sessionId

  // Atualizar badges da instância no topo
  const session = cachedSessions.find(s => s.sessionId === sessionId)
  const statusBadge = document.getElementById('instancePageStatusBadge')
  const phoneBadge = document.getElementById('instancePagePhoneBadge')

  if (statusBadge) {
    if (session && session.isConnected) {
      statusBadge.className = 'badge badge-connected'
      statusBadge.innerHTML = '<span class="badge-dot"></span> Conectado'
    } else {
      statusBadge.className = 'badge badge-stopped'
      statusBadge.innerHTML = '<span class="badge-dot"></span> Inativa'
    }
  }

  if (phoneBadge) {
    const numberDisplay = session?.user?.wid ? session.user.wid.replace('@c.us', '') : 'Não conectado'
    phoneBadge.textContent = `WhatsApp: ${numberDisplay}`
  }

  // Abre na sub-aba do Chatbot por padrão
  switchInstanceSubTab('bot')
  await loadTypebotFlowForSession(sessionId)
}

function switchInstanceSubTab(subTab) {
  const btnBot = document.getElementById('btnInstanceSubBot')
  const btnSettings = document.getElementById('btnInstanceSubSettings')

  const sectionBot = document.getElementById('instanceSubSectionBot')
  const sectionSettings = document.getElementById('instanceSubSectionSettings')

  if (btnBot) btnBot.classList.remove('active')
  if (btnSettings) btnSettings.classList.remove('active')

  if (sectionBot) sectionBot.classList.add('hidden')
  if (sectionSettings) sectionSettings.classList.add('hidden')

  if (subTab === 'settings') {
    if (btnSettings) btnSettings.classList.add('active')
    if (sectionSettings) sectionSettings.classList.remove('hidden')
    loadInstanceMetadata(currentTypebotSessionId)
    loadInstanceUsage(currentTypebotSessionId)
  } else {
    if (btnBot) btnBot.classList.add('active')
    if (sectionBot) sectionBot.classList.remove('hidden')
  }
}

async function loadInstanceUsage(sessionId) {
  if (!sessionId) return
  try {
    const res = await apiRequest(`/session/usage/${sessionId}`)
    const json = await res.json()
    if (!res.ok || !json.success || !json.data) return
    const u = json.data
    const lim = u.limits || {}
    const fmt = (cur, max) => (max && max > 0 ? `${cur} / ${max}` : `${cur}`)

    const elHour = document.getElementById('usageHourVal')
    const elDay = document.getElementById('usageDayVal')
    const elWeek = document.getElementById('usageWeekVal')
    const elMsgs = document.getElementById('usageMsgsVal')
    const el429 = document.getElementById('usage429Val')
    const tbody = document.getElementById('instUsageHistoryBody')

    if (elHour) elHour.textContent = fmt(u.currentHour, lim.rateLimitPerHour)
    if (elDay) elDay.textContent = fmt(u.today.totalRequests, lim.rateLimitPerDay)
    if (elWeek) elWeek.textContent = fmt(u.week.totalRequests, lim.rateLimitPerWeek)
    if (elMsgs) elMsgs.textContent = `${u.today.messagesSent} / ${u.today.messagesReceived}`
    if (el429) el429.textContent = String(u.today.rateLimitedCount || 0)

    if (tbody) {
      const rows = u.history || []
      if (rows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="padding:1rem; text-align:center; color:var(--text-muted);">Sem dados registrados ainda.</td></tr>'
      } else {
        tbody.innerHTML = rows.map(r => `
          <tr style="border-bottom:1px solid var(--border-color);">
            <td style="padding:0.5rem;">${escapeHtml(r.date)}</td>
            <td style="padding:0.5rem; font-weight:600;">${r.totalRequests}</td>
            <td style="padding:0.5rem;">${r.messagesSent}</td>
            <td style="padding:0.5rem;">${r.messagesReceived}</td>
            <td style="padding:0.5rem; color:${r.rateLimitedCount > 0 ? '#f87171' : 'var(--text-muted)'};">${r.rateLimitedCount}</td>
          </tr>
        `).join('')
      }
    }
  } catch (_) {}
}

// Carrega os metadados da instância (nome, tag, webhook e dono para Admin)
async function loadInstanceMetadata(sessionId) {
  if (!sessionId) return
  try {
    const res = await apiRequest(`/session/metadata/${sessionId}`)
    const json = await res.json()
    const ownerGroup = document.getElementById('instMetaOwnerGroup')
    const ownerSelect = document.getElementById('instMetaOwnerKeyId')

    if (json.success && json.data) {
      document.getElementById('instMetaName').value = json.data.name || ''
      document.getElementById('instMetaTag').value = json.data.tag || ''
      document.getElementById('instMetaWebhook').value = json.data.webhook || ''
    } else {
      document.getElementById('instMetaName').value = sessionId
      document.getElementById('instMetaTag').value = ''
      document.getElementById('instMetaWebhook').value = ''
    }

    if (ownerGroup && ownerSelect) {
      const isAdmin = currentAuth && currentAuth.role === 'admin'
      ownerGroup.classList.toggle('hidden', !isAdmin)
      if (isAdmin) {
        const keysRes = await apiRequest('/admin/keys')
        const keysJson = await keysRes.json()
        const keys = (keysRes.ok && keysJson.success && keysJson.data) ? keysJson.data : []
        const currentOwner = json.data && json.data.ownerKeyId ? String(json.data.ownerKeyId) : ''
        ownerSelect.innerHTML = '<option value="">Sem usuário (Admin)</option>' +
          keys.map(k => `<option value="${k.id}" ${String(k.id) === currentOwner ? 'selected' : ''}>${escapeHtml(k.name)} (${escapeHtml(k.email)})</option>`).join('')
      }
    }
  } catch (e) {
    console.error('Erro ao carregar metadados da instância:', e)
  }
}

// Salva os metadados da instância (nome, tag, webhook e dono para Admin)
async function saveInstanceMetadata() {
  if (!currentTypebotSessionId) return
  const name = document.getElementById('instMetaName').value.trim()
  const tag = document.getElementById('instMetaTag').value.trim()
  const webhook = document.getElementById('instMetaWebhook').value.trim()
  const payload = { name, tag, webhook }

  if (currentAuth && currentAuth.role === 'admin') {
    const ownerSelect = document.getElementById('instMetaOwnerKeyId')
    if (ownerSelect) {
      payload.ownerKeyId = ownerSelect.value ? parseInt(ownerSelect.value, 10) : null
    }
  }

  const btn = document.getElementById('btnSaveInstMeta')
  const originalHtml = btn.innerHTML
  btn.disabled = true
  btn.innerHTML = '<span>Salvando...</span>'

  try {
    const res = await apiRequest(`/session/metadata/${currentTypebotSessionId}`, {
      method: 'POST',
      body: JSON.stringify(payload)
    })
    const json = await res.json()
    if (json.success) {
      showToast('Configurações da instância salvas com sucesso!', 'success')
      // Atualiza o título na tela
      if (name) {
        document.getElementById('instancePageSessionName').textContent = `${name} (${currentTypebotSessionId})`
      }
    } else {
      showToast(json.message || 'Falha ao salvar configurações.', 'error')
    }
  } catch (e) {
    showToast('Erro de conexão ao salvar configurações.', 'error')
  } finally {
    btn.disabled = false
    btn.innerHTML = originalHtml
  }
}

function exitInstanceFlowPage() {
  switchMainTab('sessions')
}

async function loadTypebotFlowForSession(sessionId) {
  try {
    showToast(`Carregando fluxo da instância "${sessionId}"...`, 'info', 1000)
    const res = await apiRequest(`/typebot/${sessionId}`)
    const json = await res.json()
    if (!res.ok || !json.success) {
      showToast('Erro ao carregar configurações do chatbot.', 'error')
      return
    }

    currentTypebotConfig = json.flow
    renderTypebotConfigToForm(currentTypebotConfig)
  } catch (err) {
    console.error('Error fetching typebot config:', err)
  }
}

function renderTypebotConfigToForm(flow) {
  if (!flow) return

  const enabledToggle = document.getElementById('typebotEnabledToggle')
  if (enabledToggle) {
    enabledToggle.checked = !!flow.enabled
    updateBotStatusLabel(flow.enabled)
  }

  document.getElementById('typebotIgnoreGroupsCheckbox').checked = flow.ignoreGroups !== false
  document.getElementById('typebotResetKeyword').value = flow.resetKeyword || 'menu'
  document.getElementById('typebotTimeoutMinutes').value = flow.sessionTimeoutMinutes || 30
  document.getElementById('typebotHandoverMinutes').value = flow.handoverTimeoutMinutes || 60
  document.getElementById('typebotInvalidMessage').value = flow.invalidOptionMessage || 'Opção inválida! Por favor, escolha uma das opções abaixo:'

  // Configurações Humanizadas / Anti-ban
  const simTypingCheckbox = document.getElementById('typebotSimulateTypingCheckbox')
  if (simTypingCheckbox) {
    simTypingCheckbox.checked = flow.simulateTyping !== false
  }
  const typingDelayInput = document.getElementById('typebotTypingDelaySeconds')
  if (typingDelayInput) {
    typingDelayInput.value = flow.typingDelaySeconds !== undefined ? flow.typingDelaySeconds : 2
  }

  // Horário Comercial / Ausência
  const bh = flow.businessHours || {}
  const bhToggle = document.getElementById('bhEnabledToggle')
  if (bhToggle) {
    bhToggle.checked = !!bh.enabled
    document.getElementById('bhStartTime').value = bh.startTime || '08:00'
    document.getElementById('bhEndTime').value = bh.endTime || '18:00'
    document.getElementById('bhOutOfHoursMessage').value = bh.outOfHoursMessage || 'Olá {nome}! No momento nosso time está fora do horário de atendimento comercial (Segunda a Sexta, das 08h às 18h).\n\nSua mensagem foi recebida e responderemos logo no início do próximo expediente!'

    const dayCheckboxes = document.querySelectorAll('input[name="bhDay"]')
    const activeDays = bh.days || [1, 2, 3, 4, 5]
    dayCheckboxes.forEach(cb => {
      cb.checked = activeDays.includes(parseInt(cb.value))
    })

    toggleBusinessHoursFields()
  }

  // Configuração do Lembrete de Inatividade
  const reminderCheckbox = document.getElementById('typebotReminderEnabledCheckbox')
  if (reminderCheckbox) {
    reminderCheckbox.checked = !!flow.reminderEnabled
    document.getElementById('typebotReminderMinutes').value = flow.reminderTimeoutMinutes || 5
    document.getElementById('typebotReminderMessage').value = flow.reminderMessage || 'Ainda está por aí, {nome}? Digite uma opção para prosseguir ou 0 para o menu principal:'
    toggleReminderFields()
  }

  // Configuração de IA (Gemini / OpenAI)
  const ai = flow.ai || {}
  const aiToggle = document.getElementById('aiEnabledToggle')
  if (aiToggle) {
    aiToggle.checked = !!ai.enabled
    document.getElementById('aiProviderSelect').value = ai.provider || 'gemini'
    document.getElementById('aiModelInput').value = ai.model || ''
    document.getElementById('aiApiKeyInput').value = ai.apiKey || ''
    document.getElementById('aiFallbackCheckbox').checked = ai.useAsFallback !== false
    document.getElementById('aiSystemPromptInput').value = ai.systemPrompt || ''
    toggleAiFields()
  }

  renderTypebotStepsGrid(flow.steps || [])
  renderTypebotLogs(flow.logs || [])
}

function toggleAiFields() {
  const checked = document.getElementById('aiEnabledToggle')?.checked
  const box = document.getElementById('aiFieldsBox')
  if (box) box.classList.toggle('hidden', !checked)
}

function toggleBusinessHoursFields() {
  const isChecked = document.getElementById('bhEnabledToggle').checked
  const container = document.getElementById('bhFieldsContainer')
  if (container) {
    if (isChecked) {
      container.classList.remove('hidden')
    } else {
      container.classList.add('hidden')
    }
  }
}

function toggleReminderFields() {
  const isChecked = document.getElementById('typebotReminderEnabledCheckbox').checked
  const fields = document.getElementById('typebotReminderFields')
  if (isChecked) {
    fields.classList.remove('hidden')
  } else {
    fields.classList.add('hidden')
  }
}

function updateBotStatusLabel(enabled) {
  const label = document.getElementById('botActiveStatusText')
  if (!label) return
  if (enabled) {
    label.textContent = 'Ativo'
    label.style.color = 'var(--wa-green)'
  } else {
    label.textContent = 'Desativado'
    label.style.color = 'var(--text-muted)'
  }
}

function onTypebotToggleChange() {
  const isChecked = document.getElementById('typebotEnabledToggle').checked
  updateBotStatusLabel(isChecked)
  if (isChecked) {
    showToast(`Chatbot ativado para "${currentTypebotSessionId}"! Salve para aplicar.`, 'success', 2500)
  } else {
    showToast(`Chatbot desativado para "${currentTypebotSessionId}".`, 'info', 2000)
  }
}

/* ==========================================================================
   MODULE: SEGMENT TEMPLATES
   ========================================================================== */

function openTemplatesModal() {
  if (!currentTypebotSessionId) {
    showToast('Nenhuma instância selecionada.', 'warning')
    return
  }
  document.getElementById('templateSelectorModal').classList.remove('hidden')
}

async function applySegmentTemplate(templateKey) {
  if (!currentTypebotSessionId) return

  const confirmed = await showConfirmModal({
    title: 'Aplicar Modelo Pré-configurado',
    message: `Deseja substituir as etapas atuais da instância "${currentTypebotSessionId}" pelas etapas deste modelo pronto? Suas configurações de horário e anti-ban serão preservadas.`,
    okText: 'Sim, Aplicar Modelo',
    icon: '✨'
  })

  if (!confirmed) return

  try {
    showToast('Aplicando modelo de fluxo...', 'info')
    const res = await apiRequest(`/typebot/${currentTypebotSessionId}/apply-template`, {
      method: 'POST',
      body: JSON.stringify({ templateKey })
    })

    const json = await res.json()
    if (!res.ok || !json.success) {
      showToast(json.message || 'Erro ao aplicar template.', 'error')
      return
    }

    currentTypebotConfig = json.flow
    renderTypebotConfigToForm(currentTypebotConfig)
    closeModal('templateSelectorModal')
    showToast(json.message || 'Modelo aplicado com sucesso!', 'success')
  } catch (err) {
    showToast('Falha ao comunicar com o servidor.', 'error')
  }
}

function renderTypebotStepsGrid(steps) {
  const container = document.getElementById('typebotStepsContainer')
  const countSpan = document.getElementById('typebotStepsCount')
  if (!container) return

  countSpan.textContent = steps ? steps.length : 0

  if (!steps || steps.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 2.5rem; background: rgba(0,0,0,0.2); border-radius: var(--radius-md); border: 1px dashed var(--border-color); color: var(--text-dim);">
        Nenhuma etapa cadastrada no fluxo.<br>
        Clique no botão <strong>+ Nova Etapa</strong> acima para iniciar seu atendimento estilo Typebot.
      </div>
    `
    return
  }

  const stepStats = currentTypebotConfig?.stats?.steps || {}

  container.innerHTML = steps.map((step, idx) => {
    const isInitial = !!step.isInitial || step.id === 'start'
    const isHandover = !!step.isHandover
    const countHits = stepStats[step.id] || 0

    let badge = ''
    if (isInitial) {
      badge = '<span class="step-badge-initial">Menu Principal</span>'
    } else if (isHandover) {
      badge = '<span class="step-badge-handover">Atendente Humano</span>'
    }

    const stepType = step.type || 'message'
    let typeBadge = ''
    if (stepType === 'http') {
      typeBadge = '<span class="step-media-pill" style="background:rgba(59,130,246,0.18); color:#60a5fa;">🌐 HTTP</span>'
    } else if (stepType === 'ai' || step.isAiStep) {
      typeBadge = '<span class="step-media-pill" style="background:rgba(139,92,246,0.2); color:#c084fc;">🤖 IA</span>'
    } else if (stepType === 'condition') {
      typeBadge = '<span class="step-media-pill" style="background:rgba(245,158,11,0.18); color:#fbbf24;">🔀 IF</span>'
    } else if (step.input && step.input.enabled) {
      typeBadge = `<span class="step-media-pill" style="background:rgba(16,185,129,0.16); color:var(--wa-green);">📝 {${escapeHtml(step.input.variable || 'var')}}</span>`
    }

    const optionsHtml = (step.options || []).map(opt => `
      <div class="step-opt-item">
        <span class="step-opt-key">${escapeHtml(opt.key)}</span>
        <span class="step-opt-label">${escapeHtml(opt.label)}</span>
        <span class="step-opt-target">➔ ${escapeHtml(opt.nextStepId)}</span>
      </div>
    `).join('')

    const mediaBadge = step.mediaUrl ? `<span class="step-media-pill" title="Envia mídia por URL">📷 Mídia</span>` : ''
    const statsBadge = `<span class="step-stats-pill" title="Vezes que este passo foi disparado">👁️ ${countHits} acessos</span>`

    return `
      <div class="typebot-step-card ${isInitial ? 'is-initial' : ''} ${isHandover ? 'is-handover' : ''}">
        <div class="step-card-header">
          <div>
            <div class="step-card-title">
              <span>${escapeHtml(step.title || `Etapa #${idx + 1}`)}</span>
              <span class="step-id-tag">#${escapeHtml(step.id)}</span>
            </div>
            <div style="display:flex; gap:0.4rem; margin-top: 0.35rem; flex-wrap:wrap;">
              ${typeBadge}
              ${statsBadge}
              ${mediaBadge}
            </div>
          </div>
          <div>${badge}</div>
        </div>

        <div class="step-message-box">
          ${step.mediaUrl ? `<div style="font-size: 0.72rem; color: #a855f7; margin-bottom: 0.35rem; font-family: var(--font-mono); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">📎 ${escapeHtml(step.mediaUrl)}</div>` : ''}
          ${escapeHtml(step.message || '')}
        </div>

        <div class="step-options-label">
          ${(step.options && step.options.length > 0) ? `Opções de Escolha (${step.options.length}):` : 'Fim do Fluxo / Sem Opções'}
        </div>

        <div class="step-options-list">
          ${optionsHtml || '<span style="font-size: 0.75rem; color: var(--text-dim); font-style: italic;">Nenhuma opção (etapa final de resposta)</span>'}
        </div>

        <div class="step-card-actions">
          ${!isInitial ? `<button class="btn btn-secondary btn-sm" onclick="setTypebotStepAsInitial('${step.id}')" title="Tornar etapa inicial">⭐ Inicial</button>` : ''}
          <button class="btn btn-secondary btn-sm" onclick="editTypebotStep('${step.id}')" title="Editar etapa">✏️ Editar</button>
          ${!isInitial ? `<button class="btn btn-danger-outline btn-sm" onclick="deleteTypebotStep('${step.id}')" title="Excluir etapa">🗑️</button>` : ''}
        </div>
      </div>
    `
  }).join('')
}

function renderTypebotLogs(logs) {
  const container = document.getElementById('typebotInteractionLogs')
  if (!container) return

  if (!logs || logs.length === 0) {
    container.innerHTML = '<div class="log-line">Nenhuma interação registrada recentemente.</div>'
    return
  }

  container.innerHTML = logs.map(l => {
    const timeStr = new Date(l.time).toLocaleTimeString('pt-BR')
    const handoverTag = l.isHandover ? ' <span style="color:#fbbf24">[Humano]</span>' : ''
    return `
      <div class="log-line success">
        [${timeStr}] <strong>${escapeHtml(l.from)}</strong> ${l.contactName ? `(${escapeHtml(l.contactName)})` : ''}: digitou "<em>${escapeHtml(l.input)}</em>" ➔ Avançou para <strong>[${escapeHtml(l.stepTitle)}]</strong> (${escapeHtml(l.stepId)})${handoverTag}
      </div>
    `
  }).join('')
}

function clearTypebotLogsView() {
  const container = document.getElementById('typebotInteractionLogs')
  if (container) {
    container.innerHTML = '<div class="log-line">Visualização de logs limpa.</div>'
  }
}

// Salvar todas as configurações do Typebot no servidor
async function saveCurrentTypebotFlow() {
  if (!currentTypebotSessionId) {
    showToast('Selecione uma instância antes de salvar.', 'warning')
    return
  }

  const enabled = document.getElementById('typebotEnabledToggle').checked
  const ignoreGroups = document.getElementById('typebotIgnoreGroupsCheckbox').checked
  const resetKeyword = document.getElementById('typebotResetKeyword').value.trim() || 'menu'
  const sessionTimeoutMinutes = parseInt(document.getElementById('typebotTimeoutMinutes').value) || 30
  const handoverTimeoutMinutes = parseInt(document.getElementById('typebotHandoverMinutes').value) || 60
  const invalidOptionMessage = document.getElementById('typebotInvalidMessage').value.trim()

  const simulateTyping = document.getElementById('typebotSimulateTypingCheckbox')?.checked !== false
  const typingDelaySeconds = parseInt(document.getElementById('typebotTypingDelaySeconds')?.value) || 2

  const reminderEnabled = document.getElementById('typebotReminderEnabledCheckbox')?.checked || false
  const reminderTimeoutMinutes = parseInt(document.getElementById('typebotReminderMinutes')?.value) || 5
  const reminderMessage = document.getElementById('typebotReminderMessage')?.value.trim() || 'Ainda está por aí, {nome}? Digite uma opção para prosseguir ou 0 para o menu principal:'

  // Horário Comercial / Ausência
  const bhEnabled = document.getElementById('bhEnabledToggle')?.checked || false
  const bhStartTime = document.getElementById('bhStartTime')?.value || '08:00'
  const bhEndTime = document.getElementById('bhEndTime')?.value || '18:00'
  const bhOutOfHoursMessage = document.getElementById('bhOutOfHoursMessage')?.value.trim() || 'Olá {nome}! No momento nosso time está fora do horário de atendimento comercial (Segunda a Sexta, das 08h às 18h).\n\nSua mensagem foi recebida e responderemos logo no início do próximo expediente!'
  const bhDays = []
  document.querySelectorAll('input[name="bhDay"]:checked').forEach(cb => {
    bhDays.push(parseInt(cb.value))
  })

  const payload = {
    ...(currentTypebotConfig || {}),
    enabled,
    ignoreGroups,
    resetKeyword,
    sessionTimeoutMinutes,
    handoverTimeoutMinutes,
    invalidOptionMessage,
    simulateTyping,
    typingDelaySeconds,
    reminderEnabled,
    reminderTimeoutMinutes,
    reminderMessage,
    businessHours: {
      enabled: bhEnabled,
      startTime: bhStartTime,
      endTime: bhEndTime,
      days: bhDays,
      outOfHoursMessage: bhOutOfHoursMessage
    },
    ai: {
      enabled: !!document.getElementById('aiEnabledToggle')?.checked,
      provider: document.getElementById('aiProviderSelect')?.value || 'gemini',
      model: (document.getElementById('aiModelInput')?.value || '').trim(),
      apiKey: (document.getElementById('aiApiKeyInput')?.value || '').trim(),
      useAsFallback: !!document.getElementById('aiFallbackCheckbox')?.checked,
      systemPrompt: (document.getElementById('aiSystemPromptInput')?.value || '').trim(),
      maxHistory: 8
    },
    steps: currentTypebotConfig?.steps || []
  }

  try {
    showToast('Salvando fluxo do Chatbot...', 'info')
    const res = await apiRequest(`/typebot/${currentTypebotSessionId}`, {
      method: 'POST',
      body: JSON.stringify(payload)
    })

    const json = await res.json()
    if (!res.ok || !json.success) {
      showToast(json.message || 'Erro ao salvar fluxo.', 'error')
      return
    }

    currentTypebotConfig = json.flow
    showToast('Fluxo salvo com sucesso!', 'success')
  } catch (e) {
    showToast('Erro de comunicação com o servidor.', 'error')
  }
}

// Resetar estados de conversas (para testes imediatos)
async function resetTypebotStates() {
  if (!currentTypebotSessionId) {
    showToast('Selecione uma instância.', 'warning')
    return
  }

  const confirmed = await showConfirmModal({
    title: 'Limpar Estados de Conversa',
    message: 'Deseja reiniciar a posição de todos os contatos no fluxo para que possam testar o início novamente?',
    okText: 'Sim, Reiniciar',
    icon: '🔄'
  })
  if (!confirmed) return

  try {
    const res = await apiRequest(`/typebot/${currentTypebotSessionId}/reset-state`, { method: 'POST' })
    const json = await res.json()
    if (res.ok && json.success) {
      showToast('Estados reiniciados! Qualquer mensagem agora começará do início.', 'success')
    }
  } catch (e) {
    showToast('Erro ao reiniciar estados.', 'error')
  }
}

// Tornar etapa como Inicial
async function setTypebotStepAsInitial(stepId) {
  if (!currentTypebotConfig || !currentTypebotConfig.steps) return
  currentTypebotConfig.steps.forEach(s => {
    s.isInitial = (s.id === stepId)
  })
  renderTypebotStepsGrid(currentTypebotConfig.steps)
  showToast(`Etapa #${stepId} definida como inicial! Salve as alterações.`, 'info')
}

// Modal: Adicionar / Editar Etapa
function buildStepSelectOptionsHtml() {
  const existingSteps = currentTypebotConfig?.steps || []
  let html = '<option value="start">start (Menu Principal)</option>'
  existingSteps.forEach(s => {
    if (s.id !== 'start') {
      html += `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title)} (${escapeHtml(s.id)})</option>`
    }
  })
  return html
}

function populateStepSelect(selectId, selectedId = 'start') {
  const sel = document.getElementById(selectId)
  if (!sel) return
  sel.innerHTML = buildStepSelectOptionsHtml()
  sel.value = selectedId || 'start'
}

function populateStepInputNextSelect(selectedId = 'start') {
  populateStepSelect('stepInputNextStep', selectedId)
}

function onStepTypeChange() {
  const type = document.getElementById('stepTypeSelect')?.value || 'message'
  document.getElementById('stepBlockMessage')?.classList.toggle('hidden', type !== 'message')
  document.getElementById('stepBlockHttp')?.classList.toggle('hidden', type !== 'http')
  document.getElementById('stepBlockAi')?.classList.toggle('hidden', type !== 'ai')
  document.getElementById('stepBlockCondition')?.classList.toggle('hidden', type !== 'condition')
}

function addConditionRuleRow(variable = '', operator = 'equals', value = '', nextStepId = 'start') {
  const list = document.getElementById('stepConditionRulesList')
  if (!list) return
  const row = document.createElement('div')
  row.className = 'condition-rule-row'
  row.style.cssText = 'display:grid; grid-template-columns:1fr 120px 1fr 1fr auto; gap:0.4rem; align-items:center;'
  row.innerHTML = `
    <input type="text" class="form-input cond-var" placeholder="variavel" value="${escapeHtml(variable)}">
    <select class="form-select cond-op">
      <option value="equals" ${operator === 'equals' ? 'selected' : ''}>Igual a</option>
      <option value="not_equals" ${operator === 'not_equals' ? 'selected' : ''}>Diferente</option>
      <option value="contains" ${operator === 'contains' ? 'selected' : ''}>Contém</option>
      <option value="exists" ${operator === 'exists' ? 'selected' : ''}>Existe</option>
      <option value="empty" ${operator === 'empty' ? 'selected' : ''}>Vazio</option>
      <option value="gt" ${operator === 'gt' ? 'selected' : ''}>Maior que</option>
      <option value="lt" ${operator === 'lt' ? 'selected' : ''}>Menor que</option>
    </select>
    <input type="text" class="form-input cond-val" placeholder="valor" value="${escapeHtml(value)}">
    <select class="form-select cond-target">${buildStepSelectOptionsHtml()}</select>
    <button type="button" class="btn btn-danger-outline btn-sm" onclick="this.parentElement.remove()">✕</button>
  `
  const sel = row.querySelector('.cond-target')
  if (sel && nextStepId) sel.value = nextStepId
  list.appendChild(row)
}

function toggleStepInputFields() {
  const checked = document.getElementById('stepInputEnabledCheckbox')?.checked
  const box = document.getElementById('stepInputFieldsBox')
  if (box) box.classList.toggle('hidden', !checked)
}

function openAddTypebotStepModal() {
  document.getElementById('typebotStepModalTitle').textContent = 'Nova Etapa do Fluxo'
  document.getElementById('editStepId').value = ''
  document.getElementById('stepTitleInput').value = ''
  document.getElementById('stepIdentifierInput').value = 'step_' + Date.now().toString().slice(-4)
  document.getElementById('stepTypeSelect').value = 'message'
  onStepTypeChange()
  document.getElementById('stepHttpMethod').value = 'POST'
  document.getElementById('stepHttpUrl').value = ''
  document.getElementById('stepHttpBody').value = ''
  document.getElementById('stepHttpMapping').value = ''
  populateStepSelect('stepHttpNextStep', 'start')
  populateStepSelect('stepHttpErrorStep', 'start')
  document.getElementById('stepAiBlockPrompt').value = ''
  document.getElementById('stepAiSaveVar').value = 'resposta_ia'
  populateStepSelect('stepAiNextStep', 'start')
  document.getElementById('stepConditionRulesList').innerHTML = ''
  addConditionRuleRow()
  populateStepSelect('stepConditionDefaultStep', 'start')
  document.getElementById('stepMessageInput').value = ''
  document.getElementById('stepMediaUrlInput').value = ''
  document.getElementById('stepKeywordsInput').value = ''
  document.getElementById('stepWebhookUrlInput').value = ''
  document.getElementById('stepInputEnabledCheckbox').checked = false
  document.getElementById('stepInputVarName').value = ''
  document.getElementById('stepInputValidation').value = 'text'
  document.getElementById('stepInputErrorMsg').value = ''
  populateStepInputNextSelect('start')
  toggleStepInputFields()
  document.getElementById('stepIsHandoverCheckbox').checked = false
  const aiStepCb = document.getElementById('stepIsAiStepCheckbox')
  if (aiStepCb) aiStepCb.checked = false
  toggleHandoverNotice()

  // Limpar lista de opções e adicionar 2 linhas padrão
  const optionsList = document.getElementById('stepOptionsModalList')
  optionsList.innerHTML = ''
  addOptionRowToStepModal('1', 'Opção 1', 'start')
  addOptionRowToStepModal('0', 'Voltar ao Início', 'start')

  document.getElementById('typebotStepModal').classList.remove('hidden')
  document.getElementById('stepTitleInput').focus()
}

function editTypebotStep(stepId) {
  if (!currentTypebotConfig || !currentTypebotConfig.steps) return
  const step = currentTypebotConfig.steps.find(s => s.id === stepId)
  if (!step) return

  document.getElementById('typebotStepModalTitle').textContent = `Editar Etapa: ${step.title}`
  document.getElementById('editStepId').value = step.id
  document.getElementById('stepTitleInput').value = step.title || ''
  document.getElementById('stepIdentifierInput').value = step.id
  document.getElementById('stepTypeSelect').value = step.type || 'message'
  onStepTypeChange()
  const httpCfg = step.http || {}
  document.getElementById('stepHttpMethod').value = httpCfg.method || 'POST'
  document.getElementById('stepHttpUrl').value = httpCfg.url || ''
  document.getElementById('stepHttpBody').value = typeof httpCfg.body === 'string' ? httpCfg.body : (httpCfg.body ? JSON.stringify(httpCfg.body, null, 2) : '')
  document.getElementById('stepHttpMapping').value = Array.isArray(httpCfg.responseMapping)
    ? httpCfg.responseMapping.map(m => `${m.path || ''} = ${m.variable || ''}`).join('\n')
    : ''
  populateStepSelect('stepHttpNextStep', httpCfg.nextStepId || 'start')
  populateStepSelect('stepHttpErrorStep', httpCfg.errorNextStepId || 'start')

  const aiCfg = step.ai || {}
  document.getElementById('stepAiBlockPrompt').value = aiCfg.prompt || ''
  document.getElementById('stepAiSaveVar').value = aiCfg.saveToVariable || 'resposta_ia'
  populateStepSelect('stepAiNextStep', aiCfg.nextStepId || 'start')

  const condList = document.getElementById('stepConditionRulesList')
  condList.innerHTML = ''
  if (Array.isArray(step.conditions) && step.conditions.length > 0) {
    step.conditions.forEach(r => addConditionRuleRow(r.variable, r.operator, r.value, r.nextStepId))
  } else {
    addConditionRuleRow()
  }
  populateStepSelect('stepConditionDefaultStep', step.defaultNextStepId || 'start')
  document.getElementById('stepMessageInput').value = step.message || ''
  document.getElementById('stepMediaUrlInput').value = step.mediaUrl || ''
  document.getElementById('stepKeywordsInput').value = Array.isArray(step.keywords) ? step.keywords.join(', ') : ''
  document.getElementById('stepWebhookUrlInput').value = step.webhookUrl || ''
  const inp = step.input || {}
  document.getElementById('stepInputEnabledCheckbox').checked = !!inp.enabled
  document.getElementById('stepInputVarName').value = inp.variable || ''
  document.getElementById('stepInputValidation').value = inp.validation || 'text'
  document.getElementById('stepInputErrorMsg').value = inp.errorMessage || ''
  populateStepInputNextSelect(inp.nextStepId || 'start')
  toggleStepInputFields()
  document.getElementById('stepIsHandoverCheckbox').checked = !!step.isHandover
  const aiStepCb = document.getElementById('stepIsAiStepCheckbox')
  if (aiStepCb) aiStepCb.checked = !!step.isAiStep
  toggleHandoverNotice()

  const optionsList = document.getElementById('stepOptionsModalList')
  optionsList.innerHTML = ''
  if (step.options && step.options.length > 0) {
    step.options.forEach(opt => {
      addOptionRowToStepModal(opt.key, opt.label, opt.nextStepId)
    })
  }

  document.getElementById('typebotStepModal').classList.remove('hidden')
}

function toggleHandoverNotice() {
  const isChecked = document.getElementById('stepIsHandoverCheckbox').checked
  const notice = document.getElementById('handoverNotice')
  if (isChecked) {
    notice.classList.remove('hidden')
  } else {
    notice.classList.add('hidden')
  }
}

function addOptionRowToStepModal(key = '', label = '', nextStepId = '') {
  const container = document.getElementById('stepOptionsModalList')
  if (!container) return

  // Gerar opções de etapas existentes para o select de destino
  const existingSteps = currentTypebotConfig?.steps || []
  let selectOptionsHtml = '<option value="start">start (Menu Principal)</option>'
  existingSteps.forEach(s => {
    if (s.id !== 'start') {
      selectOptionsHtml += `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title)} (${escapeHtml(s.id)})</option>`
    }
  })

  const row = document.createElement('div')
  row.className = 'option-edit-row'
  row.innerHTML = `
    <input type="text" class="form-input option-edit-key" placeholder="Tecla" value="${escapeHtml(key || '')}" required title="Ex: 1, 2, 3">
    <input type="text" class="form-input option-edit-label" placeholder="Texto da opção (ex: Ver Preços)" value="${escapeHtml(label || '')}" required>
    <select class="form-select option-edit-target" title="Próxima etapa">
      ${selectOptionsHtml}
    </select>
    <button type="button" class="btn btn-danger-outline btn-sm" onclick="this.parentElement.remove()" title="Remover opção">✕</button>
  `

  // Selecionar o destino configurado
  if (nextStepId) {
    const sel = row.querySelector('.option-edit-target')
    if (sel) sel.value = nextStepId
  }

  container.appendChild(row)
}

function saveTypebotStepFromModal() {
  const editId = document.getElementById('editStepId').value
  const title = document.getElementById('stepTitleInput').value.trim()
  const id = document.getElementById('stepIdentifierInput').value.trim()
  const type = document.getElementById('stepTypeSelect')?.value || 'message'
  const message = document.getElementById('stepMessageInput').value.trim()
  const mediaUrl = document.getElementById('stepMediaUrlInput').value.trim()

  // Bloco HTTP
  const mappingLines = (document.getElementById('stepHttpMapping')?.value || '').split('\n').map(l => l.trim()).filter(Boolean)
  const responseMapping = mappingLines.map(line => {
    const [pathPart, varPart] = line.split('=').map(s => (s || '').trim())
    return varPart ? { path: pathPart, variable: varPart } : null
  }).filter(Boolean)
  const http = type === 'http'
    ? {
        method: document.getElementById('stepHttpMethod')?.value || 'POST',
        url: (document.getElementById('stepHttpUrl')?.value || '').trim(),
        body: (document.getElementById('stepHttpBody')?.value || '').trim(),
        responseMapping,
        nextStepId: document.getElementById('stepHttpNextStep')?.value || 'start',
        errorNextStepId: document.getElementById('stepHttpErrorStep')?.value || 'start'
      }
    : undefined

  // Bloco IA
  const ai = type === 'ai'
    ? {
        prompt: (document.getElementById('stepAiBlockPrompt')?.value || '').trim(),
        saveToVariable: (document.getElementById('stepAiSaveVar')?.value || 'resposta_ia').trim(),
        nextStepId: document.getElementById('stepAiNextStep')?.value || 'start'
      }
    : undefined

  // Bloco Condição (IF)
  const conditions = []
  if (type === 'condition') {
    document.querySelectorAll('#stepConditionRulesList .condition-rule-row').forEach(r => {
      const variable = r.querySelector('.cond-var').value.trim()
      const operator = r.querySelector('.cond-op').value
      const value = r.querySelector('.cond-val').value.trim()
      const nextStepId = r.querySelector('.cond-target').value
      if (variable) conditions.push({ variable, operator, value, nextStepId })
    })
  }
  const defaultNextStepId = type === 'condition' ? (document.getElementById('stepConditionDefaultStep')?.value || 'start') : undefined
  const keywordsRaw = document.getElementById('stepKeywordsInput').value.trim()
  const keywords = keywordsRaw ? keywordsRaw.split(',').map(k => k.trim()).filter(Boolean) : []
  const webhookUrl = document.getElementById('stepWebhookUrlInput').value.trim()
  const inputEnabled = document.getElementById('stepInputEnabledCheckbox').checked
  const input = inputEnabled
    ? {
        enabled: true,
        variable: document.getElementById('stepInputVarName').value.trim(),
        validation: document.getElementById('stepInputValidation').value || 'text',
        nextStepId: document.getElementById('stepInputNextStep').value || 'start',
        errorMessage: document.getElementById('stepInputErrorMsg').value.trim()
      }
    : { enabled: false }
  const isHandover = document.getElementById('stepIsHandoverCheckbox').checked
  const isAiStep = !!document.getElementById('stepIsAiStepCheckbox')?.checked

  if (!title || !id || (type === 'message' && !message)) {
    showToast('Preencha título, código e mensagem da etapa.', 'warning')
    return
  }

  // Coletar opções
  const optionRows = document.querySelectorAll('#stepOptionsModalList .option-edit-row')
  const options = []
  optionRows.forEach(r => {
    const key = r.querySelector('.option-edit-key').value.trim()
    const label = r.querySelector('.option-edit-label').value.trim()
    const nextStepId = r.querySelector('.option-edit-target').value.trim()
    if (key && label) {
      options.push({ key, label, nextStepId: nextStepId || 'start' })
    }
  })

  if (!currentTypebotConfig) {
    currentTypebotConfig = { steps: [] }
  }
  if (!currentTypebotConfig.steps) {
    currentTypebotConfig.steps = []
  }

  if (editId) {
    const idx = currentTypebotConfig.steps.findIndex(s => s.id === editId)
    if (idx !== -1) {
      currentTypebotConfig.steps[idx] = {
        ...currentTypebotConfig.steps[idx],
        id,
        type,
        title,
        message,
        mediaUrl,
        keywords,
        webhookUrl,
        input,
        http,
        ai,
        conditions: type === 'condition' ? conditions : undefined,
        defaultNextStepId,
        isHandover,
        isAiStep,
        options
      }
      showToast(`Etapa "${title}" atualizada!`, 'success')
    }
  } else {
    // Verificar se id já existe
    if (currentTypebotConfig.steps.some(s => s.id === id)) {
      showToast(`O código/ID "${id}" já está em uso por outra etapa. Escolha outro.`, 'warning')
      return
    }

    const newStep = {
      id,
      type,
      title,
      message,
      mediaUrl,
      keywords,
      webhookUrl,
      input,
      http,
      ai,
      conditions: type === 'condition' ? conditions : undefined,
      defaultNextStepId,
      isInitial: currentTypebotConfig.steps.length === 0 || id === 'start',
      isHandover,
      isAiStep,
      options
    }
    currentTypebotConfig.steps.push(newStep)
    showToast(`Etapa "${title}" adicionada!`, 'success')
  }

  closeModal('typebotStepModal')
  renderTypebotStepsGrid(currentTypebotConfig.steps)
  saveCurrentTypebotFlow()
}

async function deleteTypebotStep(stepId) {
  if (!currentTypebotConfig || !currentTypebotConfig.steps) return
  const step = currentTypebotConfig.steps.find(s => s.id === stepId)
  if (!step) return

  const confirmed = await showConfirmModal({
    title: 'Excluir Etapa',
    message: `Deseja realmente excluir a etapa "${step.title}" (${step.id})?`,
    isDanger: true,
    okText: 'Sim, Excluir',
    icon: '🗑️'
  })
  if (!confirmed) return

  currentTypebotConfig.steps = currentTypebotConfig.steps.filter(s => s.id !== stepId)
  renderTypebotStepsGrid(currentTypebotConfig.steps)
  showToast('Etapa removida.', 'info')
  saveCurrentTypebotFlow()
}

function insertStepTag(tag) {
  const textarea = document.getElementById('stepMessageInput')
  if (!textarea) return
  const start = textarea.selectionStart
  const end = textarea.selectionEnd
  const text = textarea.value
  textarea.value = text.substring(0, start) + tag + text.substring(end)
  textarea.focus()
  textarea.selectionStart = textarea.selectionEnd = start + tag.length
}

/* ==========================================================================
   SIMULADOR DE WHATSAPP (TESTAR BOT NO NAVEGADOR)
   ========================================================================== */

let simulatorCurrentStepId = null
let simulatorIsTyping = false

function openTypebotSimulator() {
  if (!currentTypebotSessionId) {
    showToast('Selecione uma instância antes de simular.', 'warning')
    return
  }

  document.getElementById('simSessionName').textContent = currentTypebotSessionId
  document.getElementById('simulatorChatBody').innerHTML = ''
  document.getElementById('simulatorTextInput').value = ''
  document.getElementById('simulatorTypingBar').classList.add('hidden')
  document.getElementById('typebotSimulatorModal').classList.remove('hidden')
  
  simulatorCurrentStepId = null
  simulatorVariables = {}
  triggerSimulatorFirstMessage()
}

let simulatorVariables = {}

async function triggerSimulatorFirstMessage() {
  appendSimulatorBubble('Olá, gostaria de saber mais informações!', 'msg-outgoing')
  await simulateBotResponse('oi')
}

function restartSimulatorChat() {
  document.getElementById('simulatorChatBody').innerHTML = ''
  simulatorCurrentStepId = null
  simulatorVariables = {}
  triggerSimulatorFirstMessage()
}

async function sendSimulatorMessage() {
  const inputEl = document.getElementById('simulatorTextInput')
  const text = inputEl.value.trim()
  if (!text || simulatorIsTyping) return

  inputEl.value = ''
  appendSimulatorBubble(text, 'msg-outgoing')
  await simulateBotResponse(text)
}

async function simulateBotResponse(userText) {
  simulatorIsTyping = true
  const typingBar = document.getElementById('simulatorTypingBar')
  const statusEl = document.getElementById('simStatus')
  
  if (typingBar) typingBar.classList.remove('hidden')
  if (statusEl) statusEl.textContent = 'digitando...'

  const delayMs = (currentTypebotConfig?.simulateTyping !== false ? (currentTypebotConfig?.typingDelaySeconds || 1.5) : 0.5) * 1000

  try {
    const res = await apiRequest(`/typebot/${currentTypebotSessionId}/simulate`, {
      method: 'POST',
      body: JSON.stringify({
        text: userText,
        currentStepId: simulatorCurrentStepId,
        contactName: 'Visitante',
        variables: simulatorVariables
      })
    })

    const json = await res.json()
    await sleep(Math.min(delayMs, 2500))

    if (typingBar) typingBar.classList.add('hidden')
    if (statusEl) statusEl.textContent = 'online'
    simulatorIsTyping = false

    if (res.ok && json.success) {
      simulatorCurrentStepId = json.stepId || json.nextStepId
      if (json.variables && typeof json.variables === 'object') {
        simulatorVariables = json.variables
      }

      let mediaHtml = ''
      if (json.mediaUrl) {
        mediaHtml = `<img src="${escapeHtml(json.mediaUrl)}" class="chat-media-preview" alt="Mídia enviada pelo bot" onerror="this.style.display='none'">`
      }

      const balloons = Array.isArray(json.balloons) && json.balloons.length > 0
        ? json.balloons
        : [json.response || json.replyText || '']
      balloons.forEach((b, idx) => {
        const prefix = idx === 0 ? mediaHtml : ''
        appendSimulatorBubble((prefix + escapeHtml(b)).replace(/\n/g, '<br>'), 'msg-incoming', true)
      })

      if (json.isHandover) {
        appendSimulatorBubble('🤝 <em>[Atendimento transferido para um operador humano]</em>', 'msg-incoming', true)
      }
    } else {
      appendSimulatorBubble('⚠️ ' + (json.message || 'Erro ao processar simulação.'), 'msg-incoming', false)
    }
  } catch (err) {
    if (typingBar) typingBar.classList.add('hidden')
    if (statusEl) statusEl.textContent = 'online'
    simulatorIsTyping = false
    appendSimulatorBubble('⚠️ Falha ao se comunicar com o simulador.', 'msg-incoming', false)
  }
}

function appendSimulatorBubble(content, typeClass, isRawHtml = false) {
  const container = document.getElementById('simulatorChatBody')
  if (!container) return

  const now = new Date()
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

  const bubble = document.createElement('div')
  bubble.className = `chat-msg ${typeClass}`
  
  if (isRawHtml) {
    bubble.innerHTML = `${content} <div class="chat-msg-time">${timeStr}</div>`
  } else {
    bubble.innerHTML = `${escapeHtml(content)} <div class="chat-msg-time">${timeStr}</div>`
  }

  container.appendChild(bubble)
  container.scrollTop = container.scrollHeight
}

/* ==========================================================================
   EXPORTAR, IMPORTAR E CLONAR FLUXO DO TYPEBOT
   ========================================================================== */

function exportTypebotBackup() {
  if (!currentTypebotConfig) {
    showToast('Nenhum fluxo carregado para exportar.', 'warning')
    return
  }

  const exportObj = {
    appName: 'whatsapp-api-typebot',
    version: '2.0',
    exportedAt: new Date().toISOString(),
    flow: currentTypebotConfig
  }

  const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(exportObj, null, 2))
  const dlAnchorElem = document.createElement('a')
  dlAnchorElem.setAttribute('href', dataStr)
  dlAnchorElem.setAttribute('download', `typebot_flow_${currentTypebotSessionId}_${Date.now()}.json`)
  dlAnchorElem.click()
  showToast('Fluxo exportado em JSON com sucesso!', 'success')
}

function importTypebotBackup(event) {
  const file = event.target.files[0]
  if (!file) return

  const reader = new FileReader()
  reader.onload = async function(e) {
    try {
      const data = JSON.parse(e.target.result)
      const importedFlow = data.flow || data
      if (importedFlow && Array.isArray(importedFlow.steps)) {
        currentTypebotConfig = {
          ...currentTypebotConfig,
          ...importedFlow,
          sessionId: currentTypebotSessionId
        }
        renderTypebotConfigToForm(currentTypebotConfig)
        await saveCurrentTypebotFlow()
        showToast('Fluxo importado e salvo com sucesso!', 'success')
      } else {
        showToast('JSON inválido ou sem etapas reconhecidas.', 'error')
      }
    } catch (err) {
      showToast('Erro ao processar arquivo JSON importado.', 'error')
    }
  }
  reader.readAsText(file)
  event.target.value = ''
}

function openCloneFlowModal() {
  if (!currentTypebotSessionId) {
    showToast('Selecione a instância que receberá o fluxo.', 'warning')
    return
  }

  document.getElementById('cloneTargetSessionLabel').textContent = currentTypebotSessionId
  const select = document.getElementById('cloneSourceSessionSelect')
  select.innerHTML = '<option value="">Selecione uma instância...</option>'

  const otherSessions = cachedSessions.filter(s => s.sessionId !== currentTypebotSessionId)
  if (otherSessions.length === 0) {
    showToast('Não há outras instâncias para copiar.', 'info')
    return
  }

  otherSessions.forEach(s => {
    const opt = document.createElement('option')
    opt.value = s.sessionId
    opt.textContent = `${s.sessionId} (${s.isConnected ? '🟢 Conectado' : '⚪ Inativo'})`
    select.appendChild(opt)
  })

  document.getElementById('typebotCloneModal').classList.remove('hidden')
}

async function submitCloneFlow() {
  const sourceSession = document.getElementById('cloneSourceSessionSelect').value
  if (!sourceSession) {
    showToast('Selecione a instância de origem.', 'warning')
    return
  }

  try {
    showToast(`Copiando fluxo de "${sourceSession}"...`, 'info')
    const res = await apiRequest(`/typebot/${currentTypebotSessionId}/clone`, {
      method: 'POST',
      body: JSON.stringify({ fromSessionId: sourceSession })
    })

    const json = await res.json()
    if (res.ok && json.success) {
      currentTypebotConfig = json.flow
      renderTypebotConfigToForm(currentTypebotConfig)
      closeModal('typebotCloneModal')
      showToast('Fluxo clonado e ativado com sucesso!', 'success')
    } else {
      showToast(json.message || 'Erro ao clonar fluxo.', 'error')
    }
  } catch (err) {
    showToast('Erro ao comunicar com o servidor.', 'error')
  }
}