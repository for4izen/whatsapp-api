const {
  API_KEY_STATUS,
  listApiKeys,
  createApiKey,
  updateApiKey,
  rotateApiKey,
  deleteApiKey
} = require('../database/apiKeyManager')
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
    const { name, email, maxInstances } = req.body
    const created = await createApiKey({ name, email, maxInstances })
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
    const { name, email, status, maxInstances } = req.body
    const updated = await updateApiKey(id, { name, email, status, maxInstances })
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

module.exports = {
  getAuthMe,
  listKeysHandler,
  createKeyHandler,
  updateKeyHandler,
  rotateKeyHandler,
  deleteKeyHandler
}
