const express = require('express')
const routes = express.Router()
const swaggerUi = require('swagger-ui-express')
const swaggerDocument = require('../swagger.json')
const { enableSwaggerEndpoint } = require('./config')

const middleware = require('./middleware')
const healthController = require('./controllers/healthController')
const apiKeyController = require('./controllers/apiKeyController')
const sessionController = require('./controllers/sessionController')
const clientController = require('./controllers/clientController')
const chatController = require('./controllers/chatController')
const groupChatController = require('./controllers/groupChatController')
const messageController = require('./controllers/messageController')
const contactController = require('./controllers/contactController')
const typebotController = require('./controllers/typebotController')

/**
 * ================
 * HEALTH & AUTH ENDPOINTS
 * ================
 */
routes.get('/ping', healthController.ping)
routes.get('/auth/me', [middleware.rateLimiter, middleware.apikey], apiKeyController.getAuthMe)

/**
 * ================
 * ADMIN API KEYS ENDPOINTS
 * ================
 */
const adminKeysRouter = express.Router()
adminKeysRouter.use(middleware.rateLimiter)
adminKeysRouter.use(middleware.apikey)
adminKeysRouter.use(middleware.requireAdmin)
routes.use('/admin/keys', adminKeysRouter)

adminKeysRouter.get('/', apiKeyController.listKeysHandler)
adminKeysRouter.post('/', apiKeyController.createKeyHandler)
adminKeysRouter.patch('/:id', apiKeyController.updateKeyHandler)
adminKeysRouter.post('/:id/rotate', apiKeyController.rotateKeyHandler)
adminKeysRouter.delete('/:id', apiKeyController.deleteKeyHandler)

routes.get('/admin/backup', [middleware.rateLimiter, middleware.apikey, middleware.requireAdmin], apiKeyController.exportAdminBackupHandler)
routes.post('/admin/backup/restore', [middleware.rateLimiter, middleware.apikey, middleware.requireAdmin], apiKeyController.restoreAdminBackupHandler)

/**
 * ================
 * TYPEBOT FLOW ENDPOINTS
 * ================
 */
const typebotRouter = express.Router()
typebotRouter.use(middleware.rateLimiter)
typebotRouter.use(middleware.apikey)
routes.use('/typebot', typebotRouter)

typebotRouter.get('/templates/list', typebotController.getTemplates)
typebotRouter.post('/:sessionId/apply-template', [middleware.sessionNameValidation, middleware.sessionOwnership], typebotController.applyTemplate)
typebotRouter.get('/:sessionId', [middleware.sessionNameValidation, middleware.sessionOwnership], typebotController.getFlow)
typebotRouter.post('/:sessionId', [middleware.sessionNameValidation, middleware.sessionOwnership], typebotController.saveFlow)
typebotRouter.post('/:sessionId/reset-state', [middleware.sessionNameValidation, middleware.sessionOwnership], typebotController.resetStates)
typebotRouter.post('/:sessionId/simulate', [middleware.sessionNameValidation, middleware.sessionOwnership], typebotController.simulate)
typebotRouter.post('/:sessionId/clone', [middleware.sessionNameValidation, middleware.sessionOwnership], typebotController.cloneFlow)

/**
 * ================
 * SESSION ENDPOINTS
 * ================
 */
const sessionRouter = express.Router()
sessionRouter.use(middleware.rateLimiter)
sessionRouter.use(middleware.apikey)
sessionRouter.use(middleware.sessionSwagger)
routes.use('/session', sessionRouter)

// List all sessions (filtered by owner for non-admin users)
sessionRouter.get('/list', sessionController.listSessions)
sessionRouter.get('/database/list', sessionController.listDatabaseSessionsHandler)

// Start session
sessionRouter.post('/start/:sessionId', middleware.sessionNameValidation, sessionController.startSession)

// Status & QR Codes
sessionRouter.get('/status/:sessionId', [middleware.sessionNameValidation, middleware.sessionOwnership], sessionController.statusSession)
sessionRouter.get('/qr/:sessionId', [middleware.sessionNameValidation, middleware.sessionOwnership], sessionController.sessionQrCode)
sessionRouter.get('/qr/:sessionId/image', [middleware.sessionNameValidation, middleware.sessionOwnership], sessionController.sessionQrCodeImage)

// Restart & Terminate single session
sessionRouter.post('/restart/:sessionId', [middleware.sessionNameValidation, middleware.sessionOwnership], sessionController.restartSession)
sessionRouter.post('/terminate/:sessionId', [middleware.sessionNameValidation, middleware.sessionOwnership], sessionController.terminateSession)

// Global terminate actions (Admin only)
sessionRouter.post('/terminateInactive', middleware.requireAdmin, sessionController.terminateInactiveSessions)
sessionRouter.post('/terminateAll', middleware.requireAdmin, sessionController.terminateAllSessions)

// Session metadata (name, phone, tag, webhook) & usage stats
sessionRouter.get('/metadata/:sessionId', [middleware.sessionNameValidation, middleware.sessionOwnership], sessionController.getSessionMetaHandler)
sessionRouter.post('/metadata/:sessionId', [middleware.sessionNameValidation, middleware.sessionOwnership], sessionController.updateSessionMetaHandler)
sessionRouter.get('/usage/:sessionId', [middleware.sessionNameValidation, middleware.sessionOwnership], sessionController.getSessionUsageHandler)

/**
 * ================
 * CLIENT ENDPOINTS
 * ================
 */
const clientRouter = express.Router()
clientRouter.use(middleware.rateLimiter)
clientRouter.use(middleware.apikey)
clientRouter.use(middleware.clientSwagger)
routes.use('/client', clientRouter)

const sessionGuard = [middleware.sessionNameValidation, middleware.sessionOwnership, middleware.instanceRateLimiter, middleware.sessionValidation]

clientRouter.get('/getClassInfo/:sessionId', sessionGuard, clientController.getClassInfo)
clientRouter.post('/acceptInvite/:sessionId', sessionGuard, clientController.acceptInvite)
clientRouter.post('/archiveChat/:sessionId', sessionGuard, clientController.archiveChat)
clientRouter.post('/createGroup/:sessionId', sessionGuard, clientController.createGroup)
clientRouter.post('/getBlockedContacts/:sessionId', sessionGuard, clientController.getBlockedContacts)
clientRouter.post('/getChatById/:sessionId', sessionGuard, clientController.getChatById)
clientRouter.post('/getChatLabels/:sessionId', sessionGuard, clientController.getChatLabels)
clientRouter.get('/getChats/:sessionId', sessionGuard, clientController.getChats)
clientRouter.post('/getChatsByLabelId/:sessionId', sessionGuard, clientController.getChatsByLabelId)
clientRouter.post('/getCommonGroups/:sessionId', sessionGuard, clientController.getCommonGroups)
clientRouter.post('/getContactById/:sessionId', sessionGuard, clientController.getContactById)
clientRouter.get('/getContacts/:sessionId', sessionGuard, clientController.getContacts)
clientRouter.post('/getInviteInfo/:sessionId', sessionGuard, clientController.getInviteInfo)
clientRouter.post('/getLabelById/:sessionId', sessionGuard, clientController.getLabelById)
clientRouter.post('/getLabels/:sessionId', sessionGuard, clientController.getLabels)
clientRouter.post('/addOrRemoveLabels/:sessionId', sessionGuard, clientController.addOrRemoveLabels)
clientRouter.post('/getNumberId/:sessionId', sessionGuard, clientController.getNumberId)
clientRouter.post('/isRegisteredUser/:sessionId', sessionGuard, clientController.isRegisteredUser)
clientRouter.post('/getProfilePicUrl/:sessionId', sessionGuard, clientController.getProfilePictureUrl)
clientRouter.get('/getState/:sessionId', [middleware.sessionNameValidation, middleware.sessionOwnership], clientController.getState)
clientRouter.post('/markChatUnread/:sessionId', sessionGuard, clientController.markChatUnread)
clientRouter.post('/muteChat/:sessionId', sessionGuard, clientController.muteChat)
clientRouter.post('/pinChat/:sessionId', sessionGuard, clientController.pinChat)
clientRouter.post('/searchMessages/:sessionId', sessionGuard, clientController.searchMessages)
clientRouter.post('/sendMessage/:sessionId', sessionGuard, clientController.sendMessage)
clientRouter.post('/sendPresenceAvailable/:sessionId', sessionGuard, clientController.sendPresenceAvailable)
clientRouter.post('/sendPresenceUnavailable/:sessionId', sessionGuard, clientController.sendPresenceUnavailable)
clientRouter.post('/sendSeen/:sessionId', sessionGuard, clientController.sendSeen)
clientRouter.post('/setDisplayName/:sessionId', sessionGuard, clientController.setDisplayName)
clientRouter.post('/setProfilePicture/:sessionId', sessionGuard, clientController.setProfilePicture)
clientRouter.post('/setStatus/:sessionId', sessionGuard, clientController.setStatus)
clientRouter.post('/unarchiveChat/:sessionId', sessionGuard, clientController.unarchiveChat)
clientRouter.post('/unmuteChat/:sessionId', sessionGuard, clientController.unmuteChat)
clientRouter.post('/unpinChat/:sessionId', sessionGuard, clientController.unpinChat)
clientRouter.get('/getWWebVersion/:sessionId', sessionGuard, clientController.getWWebVersion)
clientRouter.get('/getChannels/:sessionId', sessionGuard, clientController.getChannels)

/**
 * ================
 * CHAT ENDPOINTS
 * ================
 */
const chatRouter = express.Router()
chatRouter.use(middleware.rateLimiter)
chatRouter.use(middleware.apikey)
chatRouter.use(middleware.chatSwagger)
routes.use('/chat', chatRouter)

chatRouter.post('/getClassInfo/:sessionId', sessionGuard, chatController.getClassInfo)
chatRouter.post('/clearMessages/:sessionId', sessionGuard, chatController.clearMessages)
chatRouter.post('/clearState/:sessionId', sessionGuard, chatController.clearState)
chatRouter.post('/delete/:sessionId', sessionGuard, chatController.deleteChat)
chatRouter.post('/fetchMessages/:sessionId', sessionGuard, chatController.fetchMessages)
chatRouter.post('/getContact/:sessionId', sessionGuard, chatController.getContact)
chatRouter.post('/sendStateRecording/:sessionId', sessionGuard, chatController.sendStateRecording)
chatRouter.post('/sendStateTyping/:sessionId', sessionGuard, chatController.sendStateTyping)
chatRouter.post('/getPinnedMessages/:sessionId', sessionGuard, chatController.getPinnedMessages)

/**
 * ================
 * GROUP CHAT ENDPOINTS
 * ================
 */
const groupChatRouter = express.Router()
groupChatRouter.use(middleware.rateLimiter)
groupChatRouter.use(middleware.apikey)
groupChatRouter.use(middleware.groupChatSwagger)
routes.use('/groupChat', groupChatRouter)

groupChatRouter.post('/getClassInfo/:sessionId', sessionGuard, groupChatController.getClassInfo)
groupChatRouter.post('/addParticipants/:sessionId', sessionGuard, groupChatController.addParticipants)
groupChatRouter.post('/demoteParticipants/:sessionId', sessionGuard, groupChatController.demoteParticipants)
groupChatRouter.post('/getInviteCode/:sessionId', sessionGuard, groupChatController.getInviteCode)
groupChatRouter.post('/leave/:sessionId', sessionGuard, groupChatController.leave)
groupChatRouter.post('/promoteParticipants/:sessionId', sessionGuard, groupChatController.promoteParticipants)
groupChatRouter.post('/removeParticipants/:sessionId', sessionGuard, groupChatController.removeParticipants)
groupChatRouter.post('/revokeInvite/:sessionId', sessionGuard, groupChatController.revokeInvite)
groupChatRouter.post('/setDescription/:sessionId', sessionGuard, groupChatController.setDescription)
groupChatRouter.post('/setInfoAdminsOnly/:sessionId', sessionGuard, groupChatController.setInfoAdminsOnly)
groupChatRouter.post('/setMessagesAdminsOnly/:sessionId', sessionGuard, groupChatController.setMessagesAdminsOnly)
groupChatRouter.post('/setSubject/:sessionId', sessionGuard, groupChatController.setSubject)
groupChatRouter.post('/setPicture/:sessionId', sessionGuard, groupChatController.setPicture)
groupChatRouter.post('/deletePicture/:sessionId', sessionGuard, groupChatController.deletePicture)
groupChatRouter.post('/getMembershipRequests/:sessionId', sessionGuard, groupChatController.getMembershipRequests)
groupChatRouter.post('/approveMembershipRequests/:sessionId', sessionGuard, groupChatController.approveMembershipRequests)
groupChatRouter.post('/rejectMembershipRequests/:sessionId', sessionGuard, groupChatController.rejectMembershipRequests)

/**
 * ================
 * MESSAGE ENDPOINTS
 * ================
 */
const messageRouter = express.Router()
messageRouter.use(middleware.rateLimiter)
messageRouter.use(middleware.apikey)
messageRouter.use(middleware.messageSwagger)
routes.use('/message', messageRouter)

messageRouter.post('/getClassInfo/:sessionId', sessionGuard, messageController.getClassInfo)
messageRouter.post('/delete/:sessionId', sessionGuard, messageController.deleteMessage)
messageRouter.post('/downloadMedia/:sessionId', sessionGuard, messageController.downloadMedia)
messageRouter.post('/forward/:sessionId', sessionGuard, messageController.forward)
messageRouter.post('/getInfo/:sessionId', sessionGuard, messageController.getInfo)
messageRouter.post('/getMentions/:sessionId', sessionGuard, messageController.getMentions)
messageRouter.post('/getOrder/:sessionId', sessionGuard, messageController.getOrder)
messageRouter.post('/getPayment/:sessionId', sessionGuard, messageController.getPayment)
messageRouter.post('/getQuotedMessage/:sessionId', sessionGuard, messageController.getQuotedMessage)
messageRouter.post('/react/:sessionId', sessionGuard, messageController.react)
messageRouter.post('/reply/:sessionId', sessionGuard, messageController.reply)
messageRouter.post('/star/:sessionId', sessionGuard, messageController.star)
messageRouter.post('/unstar/:sessionId', sessionGuard, messageController.unstar)
messageRouter.post('/edit/:sessionId', sessionGuard, messageController.edit)
messageRouter.post('/pin/:sessionId', sessionGuard, messageController.pin)
messageRouter.post('/unpin/:sessionId', sessionGuard, messageController.unpin)

/**
 * ================
 * CONTACT ENDPOINTS
 * ================
 */
const contactRouter = express.Router()
contactRouter.use(middleware.rateLimiter)
contactRouter.use(middleware.apikey)
contactRouter.use(middleware.contactSwagger)
routes.use('/contact', contactRouter)

contactRouter.post('/getClassInfo/:sessionId', sessionGuard, contactController.getClassInfo)
contactRouter.post('/block/:sessionId', sessionGuard, contactController.block)
contactRouter.post('/getAbout/:sessionId', sessionGuard, contactController.getAbout)
contactRouter.post('/getChat/:sessionId', sessionGuard, contactController.getChat)
contactRouter.post('/unblock/:sessionId', sessionGuard, contactController.unblock)
contactRouter.post('/getFormattedNumber/:sessionId', sessionGuard, contactController.getFormattedNumber)
contactRouter.post('/getCountryCode/:sessionId', sessionGuard, contactController.getCountryCode)
contactRouter.post('/getProfilePicUrl/:sessionId', sessionGuard, contactController.getProfilePicUrl)

/**
 * ================
 * SWAGGER ENDPOINTS
 * ================
 */
if (enableSwaggerEndpoint) {
  routes.use('/api-docs', swaggerUi.serve)
  routes.get('/api-docs', swaggerUi.setup(swaggerDocument) /* #swagger.ignore = true */)
}

// Redirect root / to /dashboard/
routes.get('/', (req, res) => {
  res.redirect('/dashboard/')
})

module.exports = { routes }
