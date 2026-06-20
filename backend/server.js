require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const connectDB = require('./config/db');
const { initWebSocket } = require('./websocket/socket');
const apiRoutes = require('./routes/api');

const app = express();
const server = http.createServer(app);

// Connect to Database
connectDB();

// Middleware
app.use(cors());
app.use(express.json());

// Mount API routes
app.use('/', apiRoutes);

// Simple Health Check
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'OK', service: 'geofence-alert-backend' });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal Server Error' });
});

// Initialize WebSocket Hub
initWebSocket(server);

// Start Server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
