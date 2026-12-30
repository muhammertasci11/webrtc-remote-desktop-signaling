const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const cors = require('cors');

const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';
const PORT = Number(process.env.PORT) || 3000;

// Session ids are what a person reads out loud: upper-case, short, URL-safe.
const SESSION_ID_PATTERN = /^[A-Z0-9._-]{2,32}$/;
const MIN_PIN_LENGTH = 4;
const MAX_PIN_LENGTH = 64;
const MAX_SESSIONS = 500;

// A session survives a handful of wrong PINs, then cools down.
const MAX_JOIN_FAILURES = 5;
const JOIN_FAILURE_WINDOW_MS = 60 * 1000;
const JOIN_LOCK_MS = 30 * 1000;

const DEFAULT_RESOLUTION = { width: 1920, height: 1080 };

const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: ALLOWED_ORIGIN }));

// Active sessions, keyed by upper-cased session id.
const sessions = new Map();

app.get('/healthz', (req, res) => {
    res.json({
        status: 'ok',
        sessions: sessions.size,
        uptime: Math.round(process.uptime())
    });
});

app.get('/host', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'host.html'));
});

app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const io = new Server(server, {
    maxHttpBufferSize: 10e6,
    pingTimeout: 30000,
    pingInterval: 10000,
    cors: {
        origin: ALLOWED_ORIGIN,
        methods: ['GET', 'POST']
    }
});

function reply(callback, payload) {
    if (typeof callback === 'function') callback(payload);
}

function normalizeSessionId(value) {
    return String(value || '').trim().toUpperCase();
}

function normalizePin(value) {
    return String(value || '').trim();
}

function normalizeResolution(value) {
    const width = Number(value && value.width);
    const height = Number(value && value.height);
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
        return {
            width: Math.min(7680, Math.max(1, Math.round(width))),
            height: Math.min(4320, Math.max(1, Math.round(height)))
        };
    }
    return { ...DEFAULT_RESOLUTION };
}

io.on('connection', (socket) => {
    // 1. Host registration
    socket.on('register_host', (data, callback) => {
        const sessionId = normalizeSessionId(data && data.sessionId);
        const pin = normalizePin(data && data.pin);

        if (!sessionId || !pin) {
            return reply(callback, { success: false, message: 'Oturum ID ve PIN zorunludur!' });
        }
        if (!SESSION_ID_PATTERN.test(sessionId)) {
            return reply(callback, {
                success: false,
                message: 'Oturum ID 2-32 karakter olmalı (A-Z, 0-9, . _ -).'
            });
        }
        if (pin.length < MIN_PIN_LENGTH || pin.length > MAX_PIN_LENGTH) {
            return reply(callback, {
                success: false,
                message: `PIN ${MIN_PIN_LENGTH}-${MAX_PIN_LENGTH} karakter olmalı!`
            });
        }

        const existing = sessions.get(sessionId);
        if (existing && existing.hostSocketId !== socket.id) {
            return reply(callback, {
                success: false,
                message: 'Bu oturum ID şu anda kullanımda. Başka bir kod dene.'
            });
        }
        if (!existing && sessions.size >= MAX_SESSIONS) {
            return reply(callback, {
                success: false,
                message: 'Sunucu oturum kapasitesi dolu. Lütfen sonra tekrar dene.'
            });
        }

        // A socket that re-registers under a new id leaves its old session behind.
        if (socket.role === 'host' && socket.sessionId && socket.sessionId !== sessionId) {
            const previous = sessions.get(socket.sessionId);
            if (previous && previous.hostSocketId === socket.id) {
                if (previous.clientSocketId) {
                    io.to(previous.clientSocketId).emit('host_disconnected');
                }
                sessions.delete(socket.sessionId);
            }
        }

        // Re-registering over a live session replaces the viewer that was attached.
        if (existing && existing.clientSocketId) {
            io.to(existing.clientSocketId).emit('replaced');
        }

        const resolution = normalizeResolution(data && data.resolution);
        sessions.set(sessionId, {
            hostSocketId: socket.id,
            pin,
            clientSocketId: null,
            resolution,
            failedAttempts: 0,
            firstFailureAt: 0,
            lockedUntil: 0
        });

        socket.sessionId = sessionId;
        socket.role = 'host';

        console.log(`[+] HOST KAYITLI -> Oturum: ${sessionId} | ${resolution.width}x${resolution.height}`);
        reply(callback, { success: true, sessionId, pin, resolution });
    });

    // 2. Viewer join
    socket.on('join_session', (data, callback) => {
        const sessionId = normalizeSessionId(data && data.sessionId);
        const pin = normalizePin(data && data.pin);
        const session = sessions.get(sessionId);

        if (!session) {
            return reply(callback, {
                success: false,
                message: "Oturum bulunamadı! Host yayınının açık olduğundan emin olun."
            });
        }

        const now = Date.now();
        if (session.lockedUntil > now) {
            const seconds = Math.ceil((session.lockedUntil - now) / 1000);
            return reply(callback, {
                success: false,
                message: `Çok fazla hatalı deneme. ${seconds} saniye sonra tekrar dene.`
            });
        }
        if (session.lockedUntil) {
            session.lockedUntil = 0;
            session.failedAttempts = 0;
            session.firstFailureAt = 0;
        }

        if (session.pin !== pin) {
            if (!session.firstFailureAt || now - session.firstFailureAt > JOIN_FAILURE_WINDOW_MS) {
                session.firstFailureAt = now;
                session.failedAttempts = 0;
            }
            session.failedAttempts += 1;
            if (session.failedAttempts >= MAX_JOIN_FAILURES) {
                session.lockedUntil = now + JOIN_LOCK_MS;
            }
            return reply(callback, { success: false, message: 'Hatalı PIN kodu!' });
        }

        session.failedAttempts = 0;
        session.firstFailureAt = 0;

        // One viewer per session: a second join replaces the first.
        if (session.clientSocketId && session.clientSocketId !== socket.id) {
            const previous = io.sockets.sockets.get(session.clientSocketId);
            if (previous) {
                previous.role = undefined;
                previous.sessionId = undefined;
                previous.emit('replaced');
            }
        }

        session.clientSocketId = socket.id;
        socket.sessionId = sessionId;
        socket.role = 'client';

        // Tell the host a viewer is ready for the WebRTC handshake.
        io.to(session.hostSocketId).emit('client_connected', { clientSocketId: socket.id });
        console.log(`[+] İSTEMCİ BAĞLANDI -> Oturum: ${sessionId}`);

        reply(callback, { success: true, resolution: session.resolution });
    });

    // 3. WebRTC signaling relays (SDP and ICE candidates, forwarded to the peer)
    function relayToPeer(event, data) {
        if (!socket.sessionId || !socket.role) return;
        const session = sessions.get(socket.sessionId);
        if (!session) return;

        if (socket.role === 'host' && session.hostSocketId !== socket.id) return;
        if (socket.role === 'client' && session.clientSocketId !== socket.id) return;

        const targetId = socket.role === 'host' ? session.clientSocketId : session.hostSocketId;
        if (targetId) io.to(targetId).emit(event, data);
    }

    socket.on('webrtc_offer', (data) => relayToPeer('webrtc_offer', data));
    socket.on('webrtc_answer', (data) => relayToPeer('webrtc_answer', data));
    socket.on('webrtc_ice_candidate', (data) => relayToPeer('webrtc_ice_candidate', data));

    // 4. Fallback input relay while the WebRTC input channel is still negotiating
    socket.on('remote_input', (inputEvent) => {
        if (socket.role !== 'client' || !socket.sessionId) return;
        const session = sessions.get(socket.sessionId);
        if (session && session.clientSocketId === socket.id) {
            io.to(session.hostSocketId).emit('remote_input', inputEvent);
        }
    });

    // 5. Disconnect handling
    socket.on('disconnect', () => {
        if (socket.role === 'host' && socket.sessionId) {
            const session = sessions.get(socket.sessionId);
            if (session && session.hostSocketId === socket.id) {
                if (session.clientSocketId) {
                    io.to(session.clientSocketId).emit('host_disconnected');
                }
                sessions.delete(socket.sessionId);
                console.log(`[-] HOST AYRILDI: ${socket.sessionId}`);
            }
        } else if (socket.role === 'client' && socket.sessionId) {
            const session = sessions.get(socket.sessionId);
            if (session && session.clientSocketId === socket.id) {
                session.clientSocketId = null;
                io.to(session.hostSocketId).emit('client_disconnected', { clientSocketId: socket.id });
                console.log(`[-] İSTEMCİ AYRILDI: ${socket.sessionId}`);
            }
        }
    });
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n🚀 Uzaktan Masaüstü Sunucusu Aktif! Port: ${PORT}`);
});
