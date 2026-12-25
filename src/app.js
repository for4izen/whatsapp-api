const express = require('express')
const path = require('path')
const { restoreSessions } = require('./sessions')
const { routes } = require('./routes')
const { maxAttachmentSize } = require('./config')

const app = express()

// Initialize Express app
app.disable('x-powered-by')
app.set('trust proxy', 1)
app.use(express.json({ limit: maxAttachmentSize + 1000000 }))
app.use(express.urlencoded({ limit: maxAttachmentSize + 1000000, extended: true }))

// Serve static assets for dashboard
app.use('/dashboard', express.static(path.join(__dirname, '../public/dashboard')))

// API routes
app.use('/', routes)

restoreSessions()

module.exports = app
