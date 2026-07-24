const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const cors = require('cors');

const app = express();

app.use(cors({ origin: '*' }));
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const io = new Server(server, {
    maxHttpBufferSize: 10e6,
    pingTimeout: 30000,
    pingInterval: 10000,
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Active Sessions Registry
const sessions = new Map();

io.on('connection', (socket) => {
    // 1. Host Registration
    socket.on('register_host', (data, callback) => {
        const sessionId = (data?.sessionId || '').trim().toUpperCase();
        const pin = (data?.pin || '').trim();

        if (!sessionId || !pin) {
            return typeof callback === 'function' && callback({ success: false, message: 'Oturum ID ve PIN zorunludur!' });
        }

        sessions.set(sessionId, {
            hostSocketId: socket.id,
            pin: pin,
            clientSocketId: null,
            resolution: data?.resolution || { width: 1920, height: 1080 }
        });

        socket.sessionId = sessionId;
        socket.role = 'host';

        console.log(`[+] HOST KAYITLI -> Oturum: ${sessionId} | PIN: ${pin}`);
        if (typeof callback === 'function') {
            callback({ success: true, sessionId, pin });
        }
    });

    // 2. Client Join
    socket.on('join_session', ({ sessionId, pin }, callback) => {
        const id = (sessionId || '').trim().toUpperCase();
        const session = sessions.get(id);

        if (!session) {
            return callback({ success: false, message: 'Oturum bulunamadı! Bilgisayardaki ajanın açık olduğundan emin olun.' });
        }
        if (session.pin !== (pin || '').trim()) {
            return callback({ success: false, message: 'Hatalı PIN Kodu!' });
        }

        session.clientSocketId = socket.id;
        socket.sessionId = id;
        socket.role = 'client';

        // Notify host that client connected and is ready for WebRTC handshake
        io.to(session.hostSocketId).emit('client_connected', { clientSocketId: socket.id });
        console.log(`[+] İSTEMCİ BAĞLANDI -> Oturum: ${id}`);

        callback({ success: true, resolution: session.resolution });
    });

    // 3. WebRTC Signaling Relays (Lightweight JSON SDP & ICE Candidates)
    socket.on('webrtc_offer', (data) => {
        const session = sessions.get(socket.sessionId);
        if (!session) return;
        const targetId = socket.role === 'host' ? session.clientSocketId : session.hostSocketId;
        if (targetId) {
            io.to(targetId).emit('webrtc_offer', data);
        }
    });

    socket.on('webrtc_answer', (data) => {
        const session = sessions.get(socket.sessionId);
        if (!session) return;
        const targetId = socket.role === 'host' ? session.clientSocketId : session.hostSocketId;
        if (targetId) {
            io.to(targetId).emit('webrtc_answer', data);
        }
    });

    socket.on('webrtc_ice_candidate', (data) => {
        const session = sessions.get(socket.sessionId);
        if (!session) return;
        const targetId = socket.role === 'host' ? session.clientSocketId : session.hostSocketId;
        if (targetId) {
            io.to(targetId).emit('webrtc_ice_candidate', data);
        }
    });

    // Fallback Remote Input Relay (if WebRTC DataChannel is negotiating)
    socket.on('remote_input', (inputEvent) => {
        if (socket.role !== 'client' || !socket.sessionId) return;
        const session = sessions.get(socket.sessionId);
        if (session && session.hostSocketId) {
            io.to(session.hostSocketId).emit('remote_input', inputEvent);
        }
    });

    // 4. Disconnect Handling
    socket.on('disconnect', () => {
        if (socket.role === 'host' && socket.sessionId) {
            const session = sessions.get(socket.sessionId);
            if (session) {
                if (session.clientSocketId) {
                    io.to(session.clientSocketId).emit('host_disconnected');
                }
                sessions.delete(socket.sessionId);
            }
            console.log(`[-] HOST AYRILDI: ${socket.sessionId}`);
        } else if (socket.role === 'client' && socket.sessionId) {
            const session = sessions.get(socket.sessionId);
            if (session) {
                session.clientSocketId = null;
                io.to(session.hostSocketId).emit('client_disconnected');
            }
                console.log(`[-] İSTEMCİ AYRILDI: ${socket.id}`);
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n🚀 Uzaktan Masaüstü Sunucusu Aktif! Port: ${PORT}`);
});
