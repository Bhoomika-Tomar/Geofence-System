const { WebSocketServer } = require('ws');
const url = require('url');

let wss = null;

const initWebSocket = (server) => {
  wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = url.parse(request.url).pathname;

    if (pathname === '/ws/alerts') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    console.log('Client connected to WebSocket alerts');

    ws.on('close', () => {
      console.log('Client disconnected from WebSocket');
    });

    ws.on('error', (error) => {
      console.error('WebSocket client error:', error);
    });
  });
};

const broadcastAlert = (alertPayload) => {
  if (!wss) {
    console.warn('WebSocket server is not initialized');
    return;
  }

  const message = JSON.stringify(alertPayload);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) { // WebSocket.OPEN = 1
      try {
        client.send(message);
      } catch (err) {
        console.error('Error broadcasting WebSocket message:', err);
      }
    }
  });
};

module.exports = {
  initWebSocket,
  broadcastAlert
};
