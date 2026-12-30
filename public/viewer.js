/* Viewer: joins a session, receives JPEG frames and PCM audio over WebRTC data
   channels, and sends mouse / touch / keyboard events back to the host. */
(function () {
    'use strict';

    var SESSION_ID_PATTERN = /^[A-Z0-9._-]{2,32}$/;
    var MIN_PIN_LENGTH = 4;
    var JOIN_TIMEOUT_MS = 10000;
    var DEFAULT_RESOLUTION = { width: 1920, height: 1080 };
    var STUN_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];

    function $(id) { return document.getElementById(id); }

    var socket = io({
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000
    });

    var el = {
        connectScreen: $('connect-screen'),
        connectForm: $('connect-form'),
        sessionId: $('session-id'),
        pin: $('pin'),
        viewOnly: $('view-only'),
        errorMsg: $('error-msg'),
        btnConnect: $('btn-connect'),
        btnConnectLabel: document.querySelector('#btn-connect .btn-label'),
        viewer: $('viewer'),
        remoteScreen: $('remote-screen'),
        canvasWrap: $('canvas-wrap'),
        activeSessionLabel: $('active-session-label'),
        statusText: $('status-text'),
        streamStats: $('stream-stats'),
        placeholderTitle: $('placeholder-title'),
        placeholderSub: $('placeholder-sub'),
        lostOverlay: $('lost-overlay'),
        lostTitle: $('lost-title'),
        lostDesc: $('lost-desc'),
        btnReconnect: $('btn-reconnect'),
        btnDisconnect: $('btn-disconnect'),
        btnFullscreen: $('btn-fullscreen')
    };

    var state = {
        joined: false,
        viewOnly: false,
        sessionId: '',
        pin: '',
        remoteResolution: { width: DEFAULT_RESOLUTION.width, height: DEFAULT_RESOLUTION.height },
        pc: null,
        videoDc: null,
        audioDc: null,
        inputDc: null,
        pendingCandidates: [],
        remoteDescriptionSet: false,
        hasFrame: false,
        currentBlobUrl: null,
        frameTimes: [],
        joinTimer: null
    };

    /* ---------- Connect screen ---------- */

    function showError(message) {
        el.errorMsg.textContent = message;
        el.errorMsg.classList.remove('hidden');
    }

    function hideError() {
        el.errorMsg.classList.add('hidden');
        el.errorMsg.textContent = '';
    }

    function setConnecting(loading) {
        el.btnConnect.disabled = loading;
        el.btnConnect.classList.toggle('is-loading', loading);
        el.btnConnectLabel.textContent = loading ? 'Bağlanıyor…' : 'Bağlan';
    }

    function normalizeResolution(value) {
        var width = Number(value && value.width);
        var height = Number(value && value.height);
        if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
            return { width: width, height: height };
        }
        return { width: DEFAULT_RESOLUTION.width, height: DEFAULT_RESOLUTION.height };
    }

    function prefillFromUrl() {
        var params = new URLSearchParams(window.location.search);
        var session = (params.get('session') || '').trim().toUpperCase();
        var pin = (params.get('pin') || '').trim();
        if (session) el.sessionId.value = session;
        if (pin) el.pin.value = pin;
        if (params.has('session') || params.has('pin')) {
            params.delete('pin');
            params.delete('session');
            var query = params.toString();
            var clean = window.location.pathname + (query ? '?' + query : '') + window.location.hash;
            window.history.replaceState(null, '', clean);
        }
    }

    el.sessionId.addEventListener('input', function () {
        var upper = el.sessionId.value.toUpperCase();
        if (upper !== el.sessionId.value) el.sessionId.value = upper;
    });

    el.connectForm.addEventListener('submit', function (event) {
        event.preventDefault();
        hideError();

        var sessionId = el.sessionId.value.trim().toUpperCase();
        var pin = el.pin.value.trim();

        if (!sessionId || !pin) {
            showError('Oturum ID ve PIN zorunludur!');
            (!sessionId ? el.sessionId : el.pin).focus();
            return;
        }
        if (!SESSION_ID_PATTERN.test(sessionId)) {
            showError('Oturum ID 2-32 karakter olmalı (A-Z, 0-9, . _ -).');
            el.sessionId.focus();
            return;
        }
        if (pin.length < MIN_PIN_LENGTH) {
            showError('PIN en az ' + MIN_PIN_LENGTH + ' karakter olmalı!');
            el.pin.focus();
            return;
        }

        initAudioContext();
        state.sessionId = sessionId;
        state.pin = pin;
        state.viewOnly = el.viewOnly.checked;
        setConnecting(true);

        clearTimeout(state.joinTimer);
        state.joinTimer = setTimeout(function () {
            if (state.joined) return;
            setConnecting(false);
            showError('Sunucudan yanıt gelmedi. Sinyal sunucusunun açık olduğundan emin olup yeniden dene.');
        }, JOIN_TIMEOUT_MS);

        socket.emit('join_session', { sessionId: sessionId, pin: pin }, function (res) {
            clearTimeout(state.joinTimer);
            if (state.joined) return;
            setConnecting(false);

            if (res && res.success) {
                state.remoteResolution = normalizeResolution(res.resolution);
                enterViewer();
            } else {
                showError((res && res.message) || 'Bağlantı başarısız!');
                el.pin.select();
            }
        });
    });

    /* ---------- Viewer lifecycle ---------- */

    function setStatus(text) {
        el.statusText.textContent = text;
    }

    function enterViewer() {
        state.joined = true;
        state.hasFrame = false;
        state.frameTimes = [];

        el.connectScreen.classList.add('hidden');
        el.viewer.classList.remove('hidden');
        el.viewer.dataset.state = 'pending';
        el.activeSessionLabel.textContent = state.sessionId;
        el.remoteScreen.classList.toggle('view-only-mode', state.viewOnly);
        el.canvasWrap.classList.remove('has-frame');
        el.lostOverlay.classList.add('hidden');
        el.streamStats.textContent = '';
        el.placeholderTitle.textContent = state.viewOnly
            ? "Host'un yayını bekleniyor (sadece izleme)"
            : "Host'un yayını bekleniyor";
        el.placeholderSub.textContent = 'WEBRTC EL SIKIŞMASI · SDP + ICE';

        if (state.currentBlobUrl) {
            URL.revokeObjectURL(state.currentBlobUrl);
            state.currentBlobUrl = null;
        }
        el.remoteScreen.removeAttribute('src');

        setStatus('El sıkışma başlatılıyor…');
        el.remoteScreen.focus({ preventScroll: true });

        startWebRTC().catch(function (error) {
            console.warn('[viewer] startWebRTC', error);
            setLost('Bağlantı kurulamadı', 'WebRTC el sıkışması başlatılamadı. Yeniden bağlanmayı dene.');
        });
    }

    function closePeer() {
        var dcs = [state.videoDc, state.audioDc, state.inputDc];
        var pc = state.pc;
        state.pc = null;
        state.videoDc = null;
        state.audioDc = null;
        state.inputDc = null;
        state.pendingCandidates = [];
        state.remoteDescriptionSet = false;

        dcs.forEach(function (dc) {
            if (!dc) return;
            try {
                dc.onmessage = null;
                dc.onopen = null;
                dc.onclose = null;
                dc.close();
            } catch (error) { /* already closed */ }
        });

        if (pc) {
            try {
                pc.onicecandidate = null;
                pc.onconnectionstatechange = null;
                pc.oniceconnectionstatechange = null;
                pc.close();
            } catch (error) { /* already closed */ }
        }
    }

    function setLost(title, description) {
        if (!state.joined) return;
        if (el.viewer.dataset.state === 'lost') return;
        el.viewer.dataset.state = 'lost';
        el.lostTitle.textContent = title;
        el.lostDesc.textContent = description;
        el.lostOverlay.classList.remove('hidden');
        setStatus('Bağlantı koptu');
        closePeer();
        el.btnReconnect.focus({ preventScroll: true });
    }

    function resetToConnect(focusPin) {
        var keepSession = state.sessionId || el.sessionId.value.trim().toUpperCase();

        state.joined = false;
        clearTimeout(state.joinTimer);
        closePeer();

        if (state.currentBlobUrl) {
            URL.revokeObjectURL(state.currentBlobUrl);
            state.currentBlobUrl = null;
        }
        el.remoteScreen.removeAttribute('src');
        el.remoteScreen.classList.remove('view-only-mode');
        el.canvasWrap.classList.remove('has-frame');
        el.lostOverlay.classList.add('hidden');
        el.viewer.classList.add('hidden');
        el.viewer.dataset.state = 'pending';
        el.connectScreen.classList.remove('hidden');
        el.sessionId.value = keepSession;
        el.pin.value = '';
        el.streamStats.textContent = '';
        hideError();
        setConnecting(false);

        // Release the viewer slot on the relay and come back with a fresh socket id.
        socket.disconnect();
        socket.connect();

        (focusPin ? el.pin : el.sessionId).focus({ preventScroll: true });
    }

    el.btnDisconnect.addEventListener('click', function () { resetToConnect(false); });
    el.btnReconnect.addEventListener('click', function () { resetToConnect(true); });

    /* ---------- WebRTC (viewer is the offerer and opens the data channels) ---------- */

    async function flushCandidates() {
        var pc = state.pc;
        if (!pc || !state.remoteDescriptionSet) return;
        var queued = state.pendingCandidates.splice(0);
        for (var i = 0; i < queued.length; i++) {
            try {
                await pc.addIceCandidate(new RTCIceCandidate(queued[i]));
            } catch (error) { /* stale candidate for an earlier peer */ }
        }
    }

    async function startWebRTC() {
        closePeer();

        var pc = new RTCPeerConnection({ iceServers: STUN_SERVERS });
        state.pc = pc;

        var videoDc = pc.createDataChannel('video', { ordered: true });
        var audioDc = pc.createDataChannel('audio', { ordered: false });
        var inputDc = pc.createDataChannel('input', { ordered: true });
        state.videoDc = videoDc;
        state.audioDc = audioDc;
        state.inputDc = inputDc;

        videoDc.binaryType = 'arraybuffer';
        audioDc.binaryType = 'arraybuffer';

        videoDc.onmessage = function (event) {
            if (state.pc === pc) handleFrame(event.data);
        };
        audioDc.onmessage = function (event) {
            if (state.pc === pc) handleAudio(event.data);
        };
        inputDc.onopen = function () {
            if (state.pc === pc && !state.hasFrame) {
                el.placeholderSub.textContent = 'VERİ KANALI AÇIK · İLK KARE BEKLENİYOR';
            }
        };

        pc.onicecandidate = function (event) {
            if (event.candidate) socket.emit('webrtc_ice_candidate', event.candidate);
        };

        pc.oniceconnectionstatechange = function () {
            if (state.pc !== pc) return;
            if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
                if (el.viewer.dataset.state === 'pending') setStatus('El sıkışma tamamlandı, ilk kare bekleniyor…');
            }
        };

        pc.onconnectionstatechange = function () {
            if (state.pc !== pc || !state.joined) return;
            if (pc.connectionState === 'failed') {
                setLost('Bağlantı kurulamadı', 'WebRTC eşler arası bağlantı kurulamadı. Ağ kısıtlamaları (TURN gerekebilir) ya da engelleyen bir güvenlik duvarı olabilir.');
            } else if (pc.connectionState === 'closed') {
                setLost('Bağlantı kapandı', 'Eşler arası bağlantı kapandı. Yeniden bağlanmayı dene.');
            }
        };

        var offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('webrtc_offer', { sdp: offer.sdp, type: offer.type });
        setStatus('El sıkışma · yanıt bekleniyor…');
    }

    socket.on('webrtc_answer', async function (data) {
        var pc = state.pc;
        if (!pc || !data) return;
        try {
            await pc.setRemoteDescription(new RTCSessionDescription(data));
            state.remoteDescriptionSet = true;
            await flushCandidates();
            if (el.viewer.dataset.state === 'pending') setStatus('El sıkışma tamamlandı, ilk kare bekleniyor…');
        } catch (error) {
            console.warn('[viewer] webrtc_answer', error);
        }
    });

    socket.on('webrtc_ice_candidate', async function (candidate) {
        if (!candidate || !state.pc) return;
        if (!state.remoteDescriptionSet) {
            state.pendingCandidates.push(candidate);
            return;
        }
        try {
            await state.pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (error) { /* candidate arrived after the peer went away */ }
    });

    socket.on('host_disconnected', function () {
        setLost('Host bağlantısı kesildi', 'Bilgisayardaki host oturumu kapandı. Aynı kod ve PIN ile yeniden bağlanabilirsin.');
    });

    socket.on('replaced', function () {
        setLost('Oturum başka bir izleyiciye geçti', 'Bu oturuma başka bir tarayıcı bağlandı. Sunucu her oturumda tek izleyici tutar.');
    });

    socket.on('disconnect', function () {
        if (state.joined && el.viewer.dataset.state !== 'lost') {
            setLost('Sunucu bağlantısı koptu', 'Sinyal sunucusuyla bağlantı kesildi. Yeniden bağlanmak için aşağıdaki butonu kullan.');
        }
    });

    /* ---------- Frames and audio ---------- */

    function handleFrame(data) {
        var blob = data instanceof Blob ? data : new Blob([data], { type: 'image/jpeg' });
        var url = URL.createObjectURL(blob);
        el.remoteScreen.src = url;
        if (state.currentBlobUrl) URL.revokeObjectURL(state.currentBlobUrl);
        state.currentBlobUrl = url;

        var now = performance.now();
        state.frameTimes.push(now);
        while (state.frameTimes.length && now - state.frameTimes[0] > 1000) {
            state.frameTimes.shift();
        }

        if (!state.hasFrame) {
            state.hasFrame = true;
            el.canvasWrap.classList.add('has-frame');
            el.viewer.dataset.state = 'live';
            setStatus(state.viewOnly ? 'Canlı · sadece izleme' : 'Canlı');
        }

        var res = state.remoteResolution;
        el.streamStats.textContent = state.frameTimes.length + ' FPS · ' + res.width + '×' + res.height +
            (state.viewOnly ? ' · izleme' : '');
    }

    // PCM 24000 Hz mono Int16 chunks, scheduled back to back on the audio clock.
    var audioCtx = null;
    var nextAudioStartTime = 0;

    function initAudioContext() {
        try {
            if (!audioCtx) {
                var AudioCtor = window.AudioContext || window.webkitAudioContext;
                audioCtx = new AudioCtor({ sampleRate: 24000 });
            }
            if (audioCtx.state === 'suspended') audioCtx.resume();
        } catch (error) { /* audio is optional */ }
    }

    function playPCMChunk(buffer) {
        if (!buffer || !buffer.byteLength) return;
        try {
            initAudioContext();
            if (!audioCtx) return;

            var samples = new Int16Array(buffer);
            if (!samples.length) return;

            var audioBuffer = audioCtx.createBuffer(1, samples.length, 24000);
            var channel = audioBuffer.getChannelData(0);
            for (var i = 0; i < samples.length; i++) {
                channel[i] = samples[i] / 32768;
            }

            var source = audioCtx.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(audioCtx.destination);

            var currentTime = audioCtx.currentTime;
            if (nextAudioStartTime < currentTime) nextAudioStartTime = currentTime;
            source.start(nextAudioStartTime);
            nextAudioStartTime += audioBuffer.duration;
        } catch (error) {
            console.warn('[viewer] audio', error);
        }
    }

    async function handleAudio(data) {
        try {
            var buffer = data instanceof Blob ? await data.arrayBuffer() : data;
            playPCMChunk(buffer);
        } catch (error) { /* ignore malformed audio chunk */ }
    }

    window.addEventListener('touchstart', initAudioContext, { passive: true });
    window.addEventListener('click', initAudioContext, { passive: true });

    /* ---------- Fullscreen ---------- */

    function updateFullscreenButton() {
        var on = document.fullscreenElement === el.viewer;
        el.btnFullscreen.setAttribute('aria-label', on ? 'Tam ekrandan çık' : 'Tam ekran');
        el.btnFullscreen.title = on ? 'Tam ekrandan çık' : 'Tam ekran';
    }

    el.btnFullscreen.addEventListener('click', function () {
        if (!document.fullscreenElement) {
            var request = el.viewer.requestFullscreen ? el.viewer.requestFullscreen() : null;
            if (request && request.catch) request.catch(function () { });
        } else {
            var exit = document.exitFullscreen ? document.exitFullscreen() : null;
            if (exit && exit.catch) exit.catch(function () { });
        }
    });
    document.addEventListener('fullscreenchange', updateFullscreenButton);

    /* ---------- Remote input ---------- */

    function canSendInput() {
        return state.joined && !state.viewOnly && el.viewer.dataset.state !== 'lost';
    }

    function sendRemoteInput(evt) {
        if (!canSendInput()) return;
        if (state.inputDc && state.inputDc.readyState === 'open') {
            try {
                state.inputDc.send(JSON.stringify(evt));
                return;
            } catch (error) { /* fall through to the relay */ }
        }
        socket.emit('remote_input', evt);
    }

    function getCoords(touchOrMouse) {
        var rect = el.remoteScreen.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        var source = touchOrMouse.touches && touchOrMouse.touches[0]
            ? touchOrMouse.touches[0]
            : (touchOrMouse.changedTouches && touchOrMouse.changedTouches[0] ? touchOrMouse.changedTouches[0] : touchOrMouse);
        return {
            x: Math.round((source.clientX - rect.left) * (state.remoteResolution.width / rect.width)),
            y: Math.round((source.clientY - rect.top) * (state.remoteResolution.height / rect.height))
        };
    }

    function getButton(event) {
        return event.button === 1 ? 'middle' : event.button === 2 ? 'right' : 'left';
    }

    el.remoteScreen.addEventListener('pointerdown', function () {
        if (!el.lostOverlay.classList.contains('hidden')) return;
        el.remoteScreen.focus({ preventScroll: true });
    });

    el.remoteScreen.addEventListener('mousemove', function (event) {
        var c = getCoords(event);
        if (c) sendRemoteInput({ type: 'mousemove', x: c.x, y: c.y });
    });

    el.remoteScreen.addEventListener('mousedown', function (event) {
        if (!canSendInput()) return;
        event.preventDefault();
        var c = getCoords(event);
        if (c) sendRemoteInput({ type: 'mousedown', x: c.x, y: c.y, button: getButton(event) });
    });

    el.remoteScreen.addEventListener('mouseup', function (event) {
        if (!canSendInput()) return;
        event.preventDefault();
        var c = getCoords(event);
        if (c) sendRemoteInput({ type: 'mouseup', x: c.x, y: c.y, button: getButton(event) });
    });

    el.remoteScreen.addEventListener('contextmenu', function (event) { event.preventDefault(); });

    el.remoteScreen.addEventListener('wheel', function (event) {
        if (!canSendInput()) return;
        event.preventDefault();
        sendRemoteInput({ type: 'scroll', deltaY: event.deltaY < 0 ? 1 : -1 });
    }, { passive: false });

    el.remoteScreen.addEventListener('touchstart', function (event) {
        if (!canSendInput()) return;
        event.preventDefault();
        var c = getCoords(event);
        if (c) {
            sendRemoteInput({ type: 'mousemove', x: c.x, y: c.y });
            sendRemoteInput({ type: 'mousedown', x: c.x, y: c.y, button: 'left' });
        }
    }, { passive: false });

    el.remoteScreen.addEventListener('touchend', function (event) {
        if (!canSendInput()) return;
        event.preventDefault();
        var c = getCoords(event);
        if (c) sendRemoteInput({ type: 'mouseup', x: c.x, y: c.y, button: 'left' });
    }, { passive: false });

    function isLocalControlFocused() {
        var active = document.activeElement;
        if (!active || active === document.body) return false;
        return active.tagName === 'BUTTON' || active.tagName === 'A' || active.tagName === 'INPUT' || active.tagName === 'TEXTAREA';
    }

    window.addEventListener('keydown', function (event) {
        if (state.joined && !state.viewOnly && event.key === 'F6') {
            event.preventDefault();
            el.btnDisconnect.focus();
            return;
        }
        if (!canSendInput() || isLocalControlFocused()) return;
        if (['Tab', 'Alt', 'Control', 'Meta', 'F5'].indexOf(event.key) !== -1) event.preventDefault();
        sendRemoteInput({ type: 'keydown', key: event.key, code: event.code });
    });

    window.addEventListener('keyup', function (event) {
        if (!canSendInput() || isLocalControlFocused()) return;
        sendRemoteInput({ type: 'keyup', key: event.key, code: event.code });
    });

    prefillFromUrl();
})();
