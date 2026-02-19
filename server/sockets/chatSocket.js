/**
 * sockets/chatSocket.js
 * Setup Socket.IO server, handle registration and chat events.
 *
 * Client will:
 * - connect() then emit('register', { username })
 * - emit('chat', messageObj) to send a message
 *
 * Server will:
 * - emit('message', msg) to deliver incoming messages
 * - emit('activeUsers', [...]) when active list changes
 */

const { Server } = require('socket.io');
const activeUserManager = require('../services/activeUserManager');
const messageService = require('../services/messageService');

/**
 * setup(server)
 * Returns the io instance.
 */
function setup(server) {
  const io = new Server(server, {
    cors: {
      origin: true,
      credentials: true
    }
  });

  io.on('connection', (socket) => {
    console.log('Socket connected:', socket.id);

    // register event: client sends username to associate socket
    socket.on('register', async (payload) => {
      try {
        const username = payload && payload.username;
        if (!username) return;

        // store username on socket
        socket.data.username = username;
        activeUserManager.userConnected(username, socket.id);

        // deliver any undelivered messages (optional)
        const undelivered = await messageService.getUndeliveredMessages(username);
        if (undelivered && undelivered.length) {
          for (const m of undelivered) {
            socket.emit('message', m);
          }
          await messageService.markAsDelivered(undelivered);
        }

        // broadcast updated active users list
        io.emit('activeUsers', activeUserManager.getActiveUsers());
      } catch (err) {
        console.error('register handler error', err);
      }
    });

    // chat event: accept a message object and process
    socket.on('chat', async (messageObj) => {
      try {
        // messageObj expected fields: sender, receiver, content, cipher, image, type, messageId, etc.
        const saved = await messageService.sendOrStoreMessage(io, messageObj);
        // Optionally acknowledge to sender with saved record:
        socket.emit('message-saved', saved);
      } catch (err) {
        console.error('chat handler error', err);
      }
    });

    socket.on('disconnect', () => {
      const username = socket.data.username;
      if (username) {
        activeUserManager.userDisconnected(username, socket.id);
        io.emit('activeUsers', activeUserManager.getActiveUsers());
      }
      console.log('Socket disconnected:', socket.id);
    });
  });

  return io;
}

module.exports = setup;
