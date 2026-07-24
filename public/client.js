const socket = io({
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    timeout: 15000,
    extraHeaders: {
        "ngrok-skip-browser-warning": "true",
        "Bypass-Tunnel-Reminder": "true"
    }
});

const loginModal = document.getElementById('login-modal');
const connectForm = document.getElementById('connect-form');
const sessionIdInput = document.getElementById('session-id');
const pinInput = document.getElementById('pin');
const viewOnlyCheckbox = document.getElementById('view-only');
const errorMsg = document.getElementById('error-msg');
const btnConnect = document.getElementById('btn-connect');

const viewerContainer = document.getElementById('viewer-container');
const remoteScreen = document.getElementById('remote-screen');
const activeSessionLabel = document.getElementById('active-session-label');
const modeBadge = document.getElementById('mode-badge');
const btnDisconnect = document.getElementById('btn-disconnect');
const btnFullscreen = document.getElementById('btn-fullscreen');

let remoteResolution = { width: 1920, height: 1080 };
let isViewOnly = false;
let currentBlobUrl = null;

connectForm.addEventListener('submit', (e) => {
    e.preventDefault();
    errorMsg.classList.add('hidden');

    const sessionId = sessionIdInput.value.trim().toUpperCase();
    const pin = pinInput.value.trim();
    isViewOnly = viewOnlyCheckbox.checked;

    if (!sessionId || !pin) {
        errorMsg.textContent = 'Oturum ID ve PIN zorunludur!';
        errorMsg.classList.remove('hidden');
        return;
    }

    btnConnect.disabled = true;
    btnConnect.querySelector('span').textContent = 'Bağlanılıyor...';

    const timeout = setTimeout(() => {
        btnConnect.disabled = false;
        btnConnect.querySelector('span').textContent = 'Cihaza Bağlan';
        errorMsg.textContent = 'Sunucuya ulaşılamadı veya bilgisayar ajanı kapalı.';
        errorMsg.classList.remove('hidden');
    }, 10000);

    socket.emit('join_session', { sessionId, pin }, (res) => {
        clearTimeout(timeout);
        btnConnect.disabled = false;
        btnConnect.querySelector('span').textContent = 'Cihaza Bağlan';

        if (res && res.success) {
            if (res.resolution) remoteResolution = res.resolution;

            loginModal.classList.add('hidden');
            viewerContainer.classList.remove('hidden');
            activeSessionLabel.textContent = `Oturum: ${sessionId}`;

            if (isViewOnly) {
                modeBadge.classList.remove('hidden');
                remoteScreen.classList.add('view-only-mode');
            }
            remoteScreen.focus();
        } else {
            errorMsg.textContent = (res && res.message) || 'Bağlantı başarısız!';
            errorMsg.classList.remove('hidden');
        }
    });
});

// High Performance Screen Frame Rendering (Base64 string or Raw ArrayBuffer)
socket.on('screen_frame', (frameData) => {
    if (typeof frameData === 'string') {
        remoteScreen.src = 'data:image/jpeg;base64,' + frameData;
    } else if (frameData instanceof ArrayBuffer || frameData instanceof Uint8Array) {
        const blob = new Blob([frameData], { type: 'image/jpeg' });
        const newUrl = URL.createObjectURL(blob);
        remoteScreen.src = newUrl;
        if (currentBlobUrl) {
            URL.revokeObjectURL(currentBlobUrl);
        }
        currentBlobUrl = newUrl;
    }
});

socket.on('host_disconnected', () => {
    alert('Bilgisayar bağlantısı koptu!');
    window.location.reload();
});

btnDisconnect.addEventListener('click', () => window.location.reload());

btnFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
        viewerContainer.requestFullscreen().catch(() => {});
    } else {
        document.exitFullscreen().catch(() => {});
    }
});

// Coordinate calculation for Touch & Mouse
function getCoords(e) {
    const rect = remoteScreen.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;

    return {
        x: Math.round((clientX - rect.left) * (remoteResolution.width / rect.width)),
        y: Math.round((clientY - rect.top) * (remoteResolution.height / rect.height))
    };
}

function getButton(e) {
    return e.button === 1 ? 'middle' : e.button === 2 ? 'right' : 'left';
}

// Mouse Events
remoteScreen.addEventListener('mousemove', (e) => {
    if (isViewOnly) return;
    const c = getCoords(e);
    socket.emit('remote_input', { type: 'mousemove', x: c.x, y: c.y });
});

remoteScreen.addEventListener('mousedown', (e) => {
    if (isViewOnly) return;
    e.preventDefault();
    const c = getCoords(e);
    socket.emit('remote_input', { type: 'mousedown', x: c.x, y: c.y, button: getButton(e) });
});

remoteScreen.addEventListener('mouseup', (e) => {
    if (isViewOnly) return;
    e.preventDefault();
    const c = getCoords(e);
    socket.emit('remote_input', { type: 'mouseup', x: c.x, y: c.y, button: getButton(e) });
});

remoteScreen.addEventListener('contextmenu', (e) => e.preventDefault());

remoteScreen.addEventListener('wheel', (e) => {
    if (isViewOnly) return;
    e.preventDefault();
    socket.emit('remote_input', { type: 'scroll', deltaY: e.deltaY < 0 ? 1 : -1 });
}, { passive: false });

// Touch Support for Mobile Browsers
remoteScreen.addEventListener('touchstart', (e) => {
    if (isViewOnly) return;
    e.preventDefault();
    const c = getCoords(e);
    socket.emit('remote_input', { type: 'mousemove', x: c.x, y: c.y });
    socket.emit('remote_input', { type: 'mousedown', x: c.x, y: c.y, button: 'left' });
}, { passive: false });

remoteScreen.addEventListener('touchend', (e) => {
    if (isViewOnly) return;
    e.preventDefault();
    if (e.changedTouches && e.changedTouches[0]) {
        const rect = remoteScreen.getBoundingClientRect();
        const x = Math.round((e.changedTouches[0].clientX - rect.left) * (remoteResolution.width / rect.width));
        const y = Math.round((e.changedTouches[0].clientY - rect.top) * (remoteResolution.height / rect.height));
        socket.emit('remote_input', { type: 'mouseup', x: x, y: y, button: 'left' });
    }
}, { passive: false });

// Keyboard events
window.addEventListener('keydown', (e) => {
    if (viewerContainer.classList.contains('hidden') || isViewOnly) return;
    if (['Tab', 'Alt', 'Control', 'Meta', 'F5'].includes(e.key)) e.preventDefault();
    socket.emit('remote_input', { type: 'keydown', key: e.key, code: e.code });
});

window.addEventListener('keyup', (e) => {
    if (viewerContainer.classList.contains('hidden') || isViewOnly) return;
    socket.emit('remote_input', { type: 'keyup', key: e.key, code: e.code });
});
