/* Browser host: captures a screen or tab with getDisplayMedia, encodes JPEG
   frames onto the 'video' data channel, PCM onto 'audio', and shows the
   viewer's mouse / keyboard events from the 'input' channel. */
(function () {
    'use strict';

    var SESSION_ID_PATTERN = /^[A-Z0-9._-]{2,32}$/;
    var MIN_PIN_LENGTH = 4;
    var STUN_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];
    var MAX_CAPTURE_WIDTH = 1280;
    var TARGET_FPS = 12;
    var JPEG_QUALITY = 0.62;
    var MAX_FRAME_BYTES = 256 * 1024;       // stay below the SCTP message limit
    var MAX_BUFFERED_BYTES = 1024 * 1024;   // drop frames instead of building latency
    var AUDIO_SAMPLE_RATE = 24000;
    var REGISTER_TIMEOUT_MS = 8000;
    var LOG_LIMIT = 6;
    var USE_DEMO_SOURCE = new URLSearchParams(window.location.search).get('source') === 'demo';

    function $(id) { return document.getElementById(id); }

    var el = {
        hostForm: $('host-form'),
        hostSession: $('host-session'),
        hostPin: $('host-pin'),
        btnNewSession: $('btn-new-session'),
        btnNewPin: $('btn-new-pin'),
        btnStart: $('btn-start'),
        btnStartLabel: document.querySelector('#btn-start .btn-label'),
        setupView: $('setup-view'),
        liveView: $('live-view'),
        hostError: $('host-error'),
        hostStatus: $('host-status'),
        hostStatusText: $('host-status-text'),
        codeSession: $('code-session'),
        codePin: $('code-pin'),
        copySession: $('copy-session'),
        copyPin: $('copy-pin'),
        btnStop: $('btn-stop'),
        previewWrap: $('preview-wrap'),
        previewCanvas: $('preview-canvas'),
        pointer: $('pointer'),
        statResolution: $('stat-resolution'),
        statFps: $('stat-fps'),
        statFrames: $('stat-frames'),
        statAudio: $('stat-audio'),
        statAudioSep: $('stat-audio-sep'),
        inputLog: $('input-log'),
        inputCount: $('input-count')
    };

    var socket = io({
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000
    });

    var sourceVideo = document.createElement('video');
    sourceVideo.muted = true;
    sourceVideo.playsInline = true;
    sourceVideo.autoplay = true;

    var previewCtx = null;

    var host = {
        active: false,
        registered: false,
        sessionId: '',
        pin: '',
        stream: null,
        videoTrack: null,
        audioTrack: null,
        enc: { width: 1280, height: 720 },
        pc: null,
        videoDc: null,
        audioDc: null,
        inputDc: null,
        pendingCandidates: [],
        remoteDescriptionSet: false,
        loopTimer: null,
        encoding: false,
        frameTimes: [],
        framesSent: 0,
        bytesSent: 0,
        statsTimer: null,
        audio: null,
        inputCount: 0,
        lastMoveLogAt: 0,
        lastMoveType: ''
    };

    var connectedOnce = false;
    var demoAudio = null;

    /* ---------- Codes ---------- */

    function randomFrom(alphabet, length) {
        var values = new Uint32Array(length);
        (window.crypto || window.msCrypto).getRandomValues(values);
        var out = '';
        for (var i = 0; i < length; i++) out += alphabet[values[i] % alphabet.length];
        return out;
    }

    function newSessionId() { return 'PC-' + randomFrom('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 4); }
    function newPin() { return randomFrom('0123456789', 6); }

    /* ---------- Small UI helpers ---------- */

    function showError(message) {
        el.hostError.textContent = message;
        el.hostError.classList.remove('hidden');
    }

    function hideError() {
        el.hostError.classList.add('hidden');
        el.hostError.textContent = '';
    }

    function setHostStatus(state, text) {
        el.hostStatus.dataset.state = state;
        el.hostStatusText.textContent = text;
    }

    function setStartBusy(busy) {
        el.btnStart.disabled = busy;
        el.btnStart.classList.toggle('is-loading', busy);
        el.btnStartLabel.textContent = busy ? 'Ekran seçimi bekleniyor…' : 'Ekranı seç ve yayına başla';
    }

    function stopStream(stream) {
        if (!stream) return;
        stream.getTracks().forEach(function (track) {
            try { track.stop(); } catch (error) { /* already stopped */ }
        });
    }

    function copyText(text, button) {
        function markCopied() {
            if (!button.dataset.label) button.dataset.label = button.textContent;
            button.textContent = 'Kopyalandı ✓';
            button.classList.add('copied');
            clearTimeout(button._copyTimer);
            button._copyTimer = setTimeout(function () {
                button.textContent = button.dataset.label;
                button.classList.remove('copied');
            }, 1400);
        }

        function fallback() {
            var area = document.createElement('textarea');
            area.value = text;
            area.setAttribute('readonly', '');
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            try { document.execCommand('copy'); markCopied(); } catch (error) { /* clipboard unavailable */ }
            document.body.removeChild(area);
        }

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(markCopied).catch(fallback);
        } else {
            fallback();
        }
    }

    /* ---------- Demo source (no screen capture needed) ---------- */

    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    function bezier(u, p0, p1, p2, p3) {
        var v = 1 - u;
        return v * v * v * p0 + 3 * v * v * u * p1 + 3 * v * u * u * p2 + u * u * u * p3;
    }

    function pad2(n) { return n < 10 ? '0' + n : String(n); }

    function addSilentAudioTrack(stream) {
        try {
            var AudioCtor = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtor) return;
            var ctx = new AudioCtor();
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            gain.gain.value = 0;
            var dest = ctx.createMediaStreamDestination();
            osc.connect(gain);
            gain.connect(dest);
            osc.start();
            ctx.resume().catch(function () {});
            var track = dest.stream.getAudioTracks()[0];
            if (track) {
                stream.addTrack(track);
                demoAudio = { ctx: ctx, osc: osc };
            }
        } catch (error) { /* demo stays video-only */ }
    }

    function drawNode(ctx, cx, cy, title, subtitle, accent, glow) {
        var w = 210;
        var h = 96;

        roundRect(ctx, cx - w / 2, cy - h / 2, w, h, 18);
        ctx.fillStyle = 'rgba(14, 27, 50, 0.94)';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = accent;
        ctx.stroke();

        var pulse = (performance.now() / 1000) % 2.2 / 2.2;
        roundRect(ctx, cx - w / 2, cy - h / 2, w, h, 18);
        ctx.strokeStyle = glow.replace('ALPHA', (0.45 * (1 - pulse)).toFixed(3));
        ctx.lineWidth = 1 + pulse * 3;
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = '#e8eef8';
        ctx.font = '700 24px Consolas, "Cascadia Mono", monospace';
        ctx.fillText(title, cx, cy - 6);
        ctx.fillStyle = '#8193ad';
        ctx.font = '400 14px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(subtitle, cx, cy + 22);
        ctx.textAlign = 'left';
    }

    function createDemoScreen() {
        var canvas = document.createElement('canvas');
        canvas.width = 1280;
        canvas.height = 720;
        var ctx = canvas.getContext('2d');
        var started = performance.now();

        function draw() {
            var t = (performance.now() - started) / 1000;
            var W = canvas.width;
            var H = canvas.height;

            var bg = ctx.createLinearGradient(0, 0, W, H);
            bg.addColorStop(0, '#071120');
            bg.addColorStop(0.55, '#0a1c33');
            bg.addColorStop(1, '#06101d');
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, W, H);

            var glowA = ctx.createRadialGradient(W * 0.14, H * 0.1, 0, W * 0.14, H * 0.1, 520);
            glowA.addColorStop(0, 'rgba(37, 99, 235, 0.32)');
            glowA.addColorStop(1, 'rgba(37, 99, 235, 0)');
            ctx.fillStyle = glowA;
            ctx.fillRect(0, 0, W, H);

            var glowB = ctx.createRadialGradient(W * 0.9, H * 0.94, 0, W * 0.9, H * 0.94, 520);
            glowB.addColorStop(0, 'rgba(20, 184, 166, 0.2)');
            glowB.addColorStop(1, 'rgba(20, 184, 166, 0)');
            ctx.fillStyle = glowB;
            ctx.fillRect(0, 0, W, H);

            ctx.strokeStyle = 'rgba(148, 163, 184, 0.065)';
            ctx.lineWidth = 1;
            for (var gx = 0; gx <= W; gx += 48) {
                ctx.beginPath();
                ctx.moveTo(gx + 0.5, 0);
                ctx.lineTo(gx + 0.5, H);
                ctx.stroke();
            }
            for (var gy = 0; gy <= H; gy += 48) {
                ctx.beginPath();
                ctx.moveTo(0, gy + 0.5);
                ctx.lineTo(W, gy + 0.5);
                ctx.stroke();
            }

            ctx.fillStyle = '#8bb8ff';
            ctx.font = '600 15px Consolas, "Cascadia Mono", monospace';
            ctx.fillText('DEMO SOURCE  ·  GENERATED IN THE BROWSER', 56, 62);

            ctx.fillStyle = '#e8eef8';
            ctx.font = '700 46px "Segoe UI", system-ui, sans-serif';
            ctx.fillText('Ekranın doğrudan karşı tarafa akıyor', 56, 124);

            ctx.fillStyle = '#a9b8cf';
            ctx.font = '400 19px "Segoe UI", system-ui, sans-serif';
            ctx.fillText('Sunucu yalnızca SDP ve ICE mesajlarını taşır; kareler P2P veri kanalından geçer.', 56, 162);

            roundRect(ctx, 56, 206, W - 112, 352, 24);
            ctx.fillStyle = 'rgba(6, 14, 27, 0.7)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
            ctx.lineWidth = 1;
            ctx.stroke();

            var hostX = 250;
            var viewerX = W - 250;
            var nodeY = 386;

            ctx.beginPath();
            ctx.moveTo(hostX + 105, nodeY);
            ctx.bezierCurveTo(W * 0.4, 262, W * 0.6, 262, viewerX - 105, nodeY);
            ctx.strokeStyle = 'rgba(96, 165, 250, 0.35)';
            ctx.lineWidth = 3;
            ctx.setLineDash([10, 10]);
            ctx.lineDashOffset = -t * 56;
            ctx.stroke();
            ctx.setLineDash([]);

            for (var k = 0; k < 7; k++) {
                var u = (t * 0.24 + k / 7) % 1;
                var px = bezier(u, hostX + 105, W * 0.4, W * 0.6, viewerX - 105);
                var py = bezier(u, nodeY, 262, 262, nodeY);
                var alpha = 0.25 + Math.sin(u * Math.PI) * 0.7;
                ctx.beginPath();
                ctx.arc(px, py, 5.5, 0, Math.PI * 2);
                ctx.fillStyle = k % 2 === 0
                    ? 'rgba(125, 211, 252, ' + alpha.toFixed(3) + ')'
                    : 'rgba(52, 211, 153, ' + alpha.toFixed(3) + ')';
                ctx.fill();
            }

            ctx.textAlign = 'center';
            ctx.fillStyle = '#8193ad';
            ctx.font = '600 13px Consolas, "Cascadia Mono", monospace';
            ctx.fillText('P2P DATA CHANNEL  ·  JPEG + PCM + INPUT', W / 2, 316);
            ctx.textAlign = 'left';

            drawNode(ctx, hostX, nodeY, 'HOST', 'ekran kaynağı', 'rgba(96, 165, 250, 0.55)', 'rgba(96, 165, 250, ALPHA)');
            drawNode(ctx, viewerX, nodeY, 'VIEWER', 'tarayıcı', 'rgba(52, 211, 153, 0.55)', 'rgba(52, 211, 153, ALPHA)');

            ctx.fillStyle = '#8193ad';
            ctx.font = '600 14px Consolas, "Cascadia Mono", monospace';
            ctx.fillText('1280 × 720  ·  JPEG 0.62  ·  12 FPS', 56, 604);
            ctx.fillText('sinyal: Socket.IO  ·  medya: WebRTC  ·  sunucuda kayıt yok', 56, 630);

            var now = new Date();
            ctx.textAlign = 'right';
            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 42px Consolas, "Cascadia Mono", monospace';
            ctx.fillText(pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ':' + pad2(now.getSeconds()), W - 56, 678);
            ctx.textAlign = 'left';

            var sweep = (t * 0.18) % 1;
            ctx.fillStyle = 'rgba(96, 165, 250, 0.14)';
            ctx.fillRect(0, H - 6, W, 6);
            var barW = 220;
            var barX = sweep * (W + barW) - barW;
            var bar = ctx.createLinearGradient(barX, 0, barX + barW, 0);
            bar.addColorStop(0, 'rgba(96, 165, 250, 0)');
            bar.addColorStop(0.5, 'rgba(125, 211, 252, 0.9)');
            bar.addColorStop(1, 'rgba(96, 165, 250, 0)');
            ctx.fillStyle = bar;
            ctx.fillRect(barX, H - 6, barW, 6);

            requestAnimationFrame(draw);
        }

        requestAnimationFrame(draw);
        var stream = canvas.captureStream(15);
        addSilentAudioTrack(stream);
        return stream;
    }

    /* ---------- Capture ---------- */

    function requestDisplayStream() {
        if (USE_DEMO_SOURCE) return Promise.resolve(createDemoScreen());
        if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
            var unsupported = new Error('getDisplayMedia desteklenmiyor');
            unsupported.name = 'NotSupportedError';
            return Promise.reject(unsupported);
        }
        var videoConstraints = { frameRate: { ideal: 15, max: 20 } };
        return navigator.mediaDevices.getDisplayMedia({ video: videoConstraints, audio: true })
            .catch(function (error) {
                if (error && error.name === 'NotAllowedError') throw error;
                // Some browsers or platforms reject audio:true for screen capture.
                return navigator.mediaDevices.getDisplayMedia({ video: videoConstraints, audio: false });
            });
    }

    function prepareCapture(stream, track) {
        return new Promise(function (resolve, reject) {
            var video = sourceVideo;
            video.srcObject = stream;

            var settled = false;
            var poll = null;

            function finish() {
                var sourceWidth = video.videoWidth || track.getSettings().width || 1280;
                var sourceHeight = video.videoHeight || track.getSettings().height || 720;
                var scale = Math.min(1, MAX_CAPTURE_WIDTH / sourceWidth);
                var width = Math.max(2, Math.round(sourceWidth * scale / 2) * 2);
                var height = Math.max(2, Math.round(sourceHeight * scale / 2) * 2);

                el.previewCanvas.width = width;
                el.previewCanvas.height = height;
                previewCtx = el.previewCanvas.getContext('2d');
                previewCtx.imageSmoothingQuality = 'high';
                el.previewWrap.style.aspectRatio = width + ' / ' + height;
                resolve({ width: width, height: height });
            }

            function check() {
                if (settled) return true;
                if (video.videoWidth > 0 && video.videoHeight > 0) {
                    settled = true;
                    clearInterval(poll);
                    finish();
                    return true;
                }
                return false;
            }

            video.addEventListener('loadedmetadata', check);
            video.addEventListener('resize', check);

            var play = video.play();
            if (play && play.catch) {
                play.catch(function (error) {
                    if (settled) return;
                    settled = true;
                    clearInterval(poll);
                    reject(error);
                });
            }

            var attempts = 0;
            poll = setInterval(function () {
                if (check()) return;
                if (++attempts > 60) {
                    settled = true;
                    clearInterval(poll);
                    reject(new Error('Görüntü boyutu okunamadı'));
                }
            }, 50);

            check();
        });
    }

    function onTrackEnded() {
        stopHost('Ekran paylaşımı durduruldu. Yeniden başlatmak için ekranı seç.');
    }

    async function startHost() {
        hideError();

        var sessionId = el.hostSession.value.trim().toUpperCase();
        var pin = el.hostPin.value.trim();

        if (!SESSION_ID_PATTERN.test(sessionId)) {
            showError('Oturum ID 2-32 karakter olmalı (A-Z, 0-9, . _ -).');
            el.hostSession.focus();
            return;
        }
        if (pin.length < MIN_PIN_LENGTH) {
            showError('PIN en az ' + MIN_PIN_LENGTH + ' karakter olmalı!');
            el.hostPin.focus();
            return;
        }

        setStartBusy(true);

        var stream;
        try {
            stream = await requestDisplayStream();
        } catch (error) {
            setStartBusy(false);
            if (error && error.name === 'NotAllowedError') {
                showError('Ekran paylaşımı iptal edildi. Yayına başlamak için bir ekran veya sekme seçmelisin.');
            } else if (error && error.name === 'NotSupportedError') {
                showError('Bu tarayıcı ekran paylaşımını desteklemiyor. Güncel Chrome, Edge veya Firefox dene.');
            } else {
                showError('Ekran yakalanamadı: ' + (error && error.message ? error.message : 'bilinmeyen hata'));
            }
            return;
        }

        var videoTrack = stream.getVideoTracks()[0];
        if (!videoTrack) {
            stopStream(stream);
            setStartBusy(false);
            showError('Paylaşılan görüntü izi bulunamadı.');
            return;
        }

        var enc;
        try {
            enc = await prepareCapture(stream, videoTrack);
        } catch (error) {
            stopStream(stream);
            setStartBusy(false);
            showError('Ekran akışı başlatılamadı.');
            return;
        }

        host.sessionId = sessionId;
        host.pin = pin;
        host.stream = stream;
        host.videoTrack = videoTrack;
        host.audioTrack = stream.getAudioTracks()[0] || null;
        host.enc = enc;

        registerHost(function (res) {
            setStartBusy(false);
            if (!res || !res.success) {
                stopStream(stream);
                host.stream = null;
                host.videoTrack = null;
                host.audioTrack = null;
                sourceVideo.srcObject = null;
                showError((res && res.message) || 'Oturum kaydedilemedi.');
                return;
            }
            host.registered = true;
            host.active = true;
            enterLive();
        });
    }

    function registerHost(done) {
        var finished = false;
        var timer = setTimeout(function () {
            if (finished) return;
            finished = true;
            done({ success: false, message: 'Sunucudan yanıt gelmedi. Sinyal sunucusunun açık olduğundan emin ol.' });
        }, REGISTER_TIMEOUT_MS);

        socket.emit('register_host', {
            sessionId: host.sessionId,
            pin: host.pin,
            resolution: { width: host.enc.width, height: host.enc.height }
        }, function (res) {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            done(res);
        });
    }

    /* ---------- Live state ---------- */

    function enterLive() {
        el.setupView.classList.add('hidden');
        el.liveView.classList.remove('hidden');
        el.codeSession.textContent = host.sessionId;
        el.codePin.textContent = host.pin;
        el.previewWrap.classList.add('is-live');
        el.statResolution.textContent = host.enc.width + '×' + host.enc.height;
        el.statFps.textContent = '0 FPS';
        el.statFrames.textContent = '0 kare';
        el.statAudio.classList.add('hidden');
        el.statAudioSep.classList.add('hidden');
        resetInputLog();
        setHostStatus('waiting', 'İzleyici bekleniyor…');

        host.framesSent = 0;
        host.bytesSent = 0;
        host.frameTimes = [];

        host.videoTrack.addEventListener('ended', onTrackEnded);
        drawFrame();
        startLoop();
        startStatsLoop();
    }

    function drawFrame() {
        if (!previewCtx || sourceVideo.readyState < 2) return false;
        previewCtx.drawImage(sourceVideo, 0, 0, host.enc.width, host.enc.height);
        return true;
    }

    function startLoop() {
        stopLoop();
        var interval = Math.round(1000 / TARGET_FPS);
        host.loopTimer = setInterval(function () {
            if (!host.active || !drawFrame()) return;
            trySendFrame();
        }, interval);
    }

    function stopLoop() {
        if (host.loopTimer) {
            clearInterval(host.loopTimer);
            host.loopTimer = null;
        }
    }

    function trySendFrame() {
        var dc = host.videoDc;
        if (!dc || dc.readyState !== 'open' || host.encoding) return;
        if (dc.bufferedAmount > MAX_BUFFERED_BYTES) return;

        host.encoding = true;
        el.previewCanvas.toBlob(function (blob) {
            if (!blob) {
                host.encoding = false;
                return;
            }
            blob.arrayBuffer().then(function (buffer) {
                host.encoding = false;
                var current = host.videoDc;
                if (!current || current.readyState !== 'open' || buffer.byteLength > MAX_FRAME_BYTES) return;
                try {
                    current.send(buffer);
                    host.framesSent += 1;
                    host.bytesSent += buffer.byteLength;
                    var now = performance.now();
                    host.frameTimes.push(now);
                    while (host.frameTimes.length && now - host.frameTimes[0] > 1000) {
                        host.frameTimes.shift();
                    }
                } catch (error) { /* channel is closing */ }
            }).catch(function () {
                host.encoding = false;
            });
        }, 'image/jpeg', JPEG_QUALITY);
    }

    function startStatsLoop() {
        if (host.statsTimer) clearInterval(host.statsTimer);
        host.statsTimer = setInterval(function () {
            if (!host.active) return;
            el.statFps.textContent = host.frameTimes.length + ' FPS';
            el.statFrames.textContent = host.framesSent + ' kare';
            var audioOn = !!(host.audioTrack && host.audio && host.audioDc && host.audioDc.readyState === 'open');
            el.statAudio.classList.toggle('hidden', !audioOn);
            el.statAudioSep.classList.toggle('hidden', !audioOn);
        }, 500);
    }

    function stopHost(message) {
        var wasActive = host.active;
        host.active = false;
        host.registered = false;

        if (host.videoTrack) {
            try { host.videoTrack.removeEventListener('ended', onTrackEnded); } catch (error) { /* ignore */ }
        }

        teardownPeer();
        stopLoop();
        if (host.statsTimer) {
            clearInterval(host.statsTimer);
            host.statsTimer = null;
        }
        if (host.stream) stopStream(host.stream);
        sourceVideo.srcObject = null;
        if (demoAudio) {
            try { demoAudio.osc.stop(); } catch (error) { /* already stopped */ }
            try { demoAudio.ctx.close(); } catch (error) { /* already closed */ }
            demoAudio = null;
        }

        host.stream = null;
        host.videoTrack = null;
        host.audioTrack = null;
        host.framesSent = 0;
        host.bytesSent = 0;
        host.frameTimes = [];

        el.liveView.classList.add('hidden');
        el.previewWrap.classList.remove('is-live');
        el.setupView.classList.remove('hidden');
        el.hostSession.value = host.sessionId || el.hostSession.value;
        el.hostPin.value = host.pin || el.hostPin.value;
        el.statResolution.textContent = '—';
        el.statFps.textContent = '0 FPS';
        el.statFrames.textContent = '0 kare';
        el.statAudio.classList.add('hidden');
        el.statAudioSep.classList.add('hidden');
        el.pointer.classList.remove('visible', 'is-down');
        el.pointer.style.left = '';
        el.pointer.style.top = '';
        setHostStatus('idle', 'Hazır');
        hideError();
        if (message) showError(message);
        setStartBusy(false);

        if (wasActive) {
            // Dropping the socket releases the session row on the relay.
            socket.disconnect();
            socket.connect();
        }
    }

    /* ---------- Peer connection (host answers the viewer's offer) ---------- */

    function teardownPeer() {
        var dcs = [host.videoDc, host.audioDc, host.inputDc];
        var pc = host.pc;

        host.pc = null;
        host.videoDc = null;
        host.audioDc = null;
        host.inputDc = null;
        host.pendingCandidates = [];
        host.remoteDescriptionSet = false;
        host.encoding = false;

        stopAudioPipeline();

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
                pc.ondatachannel = null;
                pc.onconnectionstatechange = null;
                pc.close();
            } catch (error) { /* already closed */ }
        }
    }

    async function flushCandidates() {
        var pc = host.pc;
        if (!pc || !host.remoteDescriptionSet) return;
        var queued = host.pendingCandidates.splice(0);
        for (var i = 0; i < queued.length; i++) {
            try {
                await pc.addIceCandidate(new RTCIceCandidate(queued[i]));
            } catch (error) { /* stale candidate */ }
        }
    }

    function setupDataChannel(channel) {
        if (channel.label === 'video') {
            channel.binaryType = 'arraybuffer';
            host.videoDc = channel;
            channel.onopen = function () {
                if (host.videoDc === channel) setHostStatus('live', 'Canlı yayın');
            };
            channel.onclose = function () {
                if (host.videoDc === channel) host.videoDc = null;
                if (host.active && host.pc && host.pc.connectionState !== 'closed') {
                    setHostStatus('waiting', 'Kare kanalı kapandı');
                }
            };
            if (channel.readyState === 'open') channel.onopen();
        } else if (channel.label === 'audio') {
            channel.binaryType = 'arraybuffer';
            host.audioDc = channel;
            channel.onopen = function () {
                if (host.audioDc === channel) startAudioPipeline();
            };
            channel.onclose = function () {
                if (host.audioDc === channel) {
                    host.audioDc = null;
                    stopAudioPipeline();
                }
            };
            if (channel.readyState === 'open') channel.onopen();
        } else if (channel.label === 'input') {
            host.inputDc = channel;
            channel.onmessage = function (event) {
                if (host.inputDc !== channel) return;
                handleInputEvent(parseInput(event.data));
            };
            channel.onclose = function () {
                if (host.inputDc === channel) host.inputDc = null;
            };
        }
    }

    async function handleOffer(data) {
        teardownPeer();

        var pc = new RTCPeerConnection({ iceServers: STUN_SERVERS });
        host.pc = pc;

        pc.onicecandidate = function (event) {
            if (event.candidate) socket.emit('webrtc_ice_candidate', event.candidate);
        };
        pc.ondatachannel = function (event) {
            if (host.pc === pc) setupDataChannel(event.channel);
        };
        pc.onconnectionstatechange = function () {
            if (host.pc !== pc || !host.active) return;
            var connection = pc.connectionState;
            if (connection === 'connected') {
                if (host.videoDc && host.videoDc.readyState === 'open') setHostStatus('live', 'Canlı yayın');
            } else if (connection === 'failed') {
                setHostStatus('error', 'WebRTC bağlantısı kurulamadı');
            } else if (connection === 'disconnected') {
                setHostStatus('waiting', 'Bağlantı zayıf, toparlanması bekleniyor…');
            }
        };

        try {
            await pc.setRemoteDescription(new RTCSessionDescription(data));
            host.remoteDescriptionSet = true;
            await flushCandidates();
            var answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket.emit('webrtc_answer', { sdp: answer.sdp, type: answer.type });
            setHostStatus('waiting', 'Yanıt gönderildi · kanal bekleniyor…');
        } catch (error) {
            console.warn('[host] offer', error);
            setHostStatus('error', 'Offer işlenemedi');
        }
    }

    function reRegister() {
        registerHost(function (res) {
            if (!host.active) return;
            if (res && res.success) {
                setHostStatus('waiting', 'Yeniden bağlandı · izleyici bekleniyor…');
            } else {
                stopHost((res && res.message) || 'Oturum yeniden kaydedilemedi.');
            }
        });
    }

    /* ---------- Viewer input events ---------- */

    function parseInput(data) {
        if (typeof data === 'string') {
            try { return JSON.parse(data); } catch (error) { return null; }
        }
        return data && typeof data === 'object' ? data : null;
    }

    function buttonLabel(button) {
        return button === 'right' ? 'sağ' : button === 'middle' ? 'orta' : 'sol';
    }

    function movePointer(x, y) {
        var width = host.enc.width || 1;
        var height = host.enc.height || 1;
        var percentX = Math.min(100, Math.max(0, (x / width) * 100));
        var percentY = Math.min(100, Math.max(0, (y / height) * 100));
        el.pointer.style.left = percentX + '%';
        el.pointer.style.top = percentY + '%';
        el.pointer.classList.add('visible');
    }

    function addLogRow(type, detail) {
        var empty = document.getElementById('input-empty');
        if (empty) empty.remove();

        var row = document.createElement('li');
        var eventCell = document.createElement('span');
        eventCell.className = 'ev';
        eventCell.textContent = type;

        var detailCell = document.createElement('span');
        detailCell.className = 'ev-detail';
        detailCell.textContent = detail;

        row.appendChild(eventCell);
        row.appendChild(detailCell);
        el.inputLog.insertBefore(row, el.inputLog.firstChild);

        while (el.inputLog.children.length > LOG_LIMIT) {
            el.inputLog.removeChild(el.inputLog.lastChild);
        }
    }

    function updateTopLogDetail(detail) {
        var first = el.inputLog.firstElementChild;
        if (!first || first.classList.contains('empty')) return;
        var eventCell = first.querySelector('.ev');
        var detailCell = first.querySelector('.ev-detail');
        if (eventCell && detailCell && eventCell.textContent === 'mousemove') {
            detailCell.textContent = detail;
        }
    }

    function resetInputLog() {
        el.inputLog.textContent = '';
        var empty = document.createElement('li');
        empty.className = 'empty';
        empty.id = 'input-empty';
        empty.textContent = 'İzleyici bağlanınca fare ve klavye olayları burada görünür.';
        el.inputLog.appendChild(empty);

        host.inputCount = 0;
        host.lastMoveLogAt = 0;
        host.lastMoveType = '';
        el.inputCount.textContent = '0 olay';
        el.pointer.classList.remove('visible', 'is-down');
        el.pointer.style.left = '';
        el.pointer.style.top = '';
    }

    function handleInputEvent(evt) {
        if (!evt || typeof evt !== 'object' || !host.active) return;
        var type = String(evt.type || '');
        var detail = '';
        var pointer = null;

        if (type === 'mousemove' || type === 'mousedown' || type === 'mouseup') {
            var x = Number(evt.x);
            var y = Number(evt.y);
            if (!Number.isFinite(x) || !Number.isFinite(y)) return;
            detail = Math.round(x) + ', ' + Math.round(y);
            if (type === 'mousedown') detail = buttonLabel(evt.button) + ' · ' + detail;
            pointer = { x: x, y: y };
            if (type === 'mousedown') el.pointer.classList.add('is-down');
            if (type === 'mouseup') el.pointer.classList.remove('is-down');
        } else if (type === 'scroll') {
            detail = Number(evt.deltaY) > 0 ? 'yukarı' : 'aşağı';
        } else if (type === 'keydown' || type === 'keyup') {
            detail = String(evt.key != null ? evt.key : '') + (evt.code ? ' (' + evt.code + ')' : '');
        } else {
            return;
        }

        host.inputCount += 1;
        el.inputCount.textContent = host.inputCount + ' olay';

        if (pointer) movePointer(pointer.x, pointer.y);

        if (type === 'mousemove') {
            var now = performance.now();
            if (host.lastMoveType === 'mousemove' && now - host.lastMoveLogAt < 100) {
                updateTopLogDetail(detail);
                return;
            }
            host.lastMoveLogAt = now;
            host.lastMoveType = 'mousemove';
        } else {
            host.lastMoveType = type;
        }

        addLogRow(type, detail);
    }

    /* ---------- Audio: captured track -> PCM 24 kHz mono Int16 ---------- */

    function startAudioPipeline() {
        if (!host.audioTrack || host.audio || !host.audioDc) return;

        var AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor || !window.AudioWorkletNode || !window.Blob) return;

        try {
            var ctx = new AudioCtor();
            var workletUrl = URL.createObjectURL(new Blob([[
                'class PcmTapProcessor extends AudioWorkletProcessor {',
                '  process(inputs) {',
                '    var input = inputs[0] && inputs[0][0];',
                '    if (input && input.length) this.port.postMessage(input.slice(0));',
                '    return true;',
                '  }',
                '}',
                "registerProcessor('pcm-tap', PcmTapProcessor);"
            ].join('\n')], { type: 'application/javascript' }));

            var pipeline = { ctx: ctx, workletUrl: workletUrl, source: null, node: null, closed: false };
            host.audio = pipeline;

            ctx.audioWorklet.addModule(workletUrl).then(function () {
                if (pipeline.closed) return;
                var source = ctx.createMediaStreamSource(new MediaStream([host.audioTrack]));
                var node = new AudioWorkletNode(ctx, 'pcm-tap', {
                    numberOfInputs: 1,
                    numberOfOutputs: 1,
                    channelCount: 1,
                    channelCountMode: 'explicit'
                });
                pipeline.source = source;
                pipeline.node = node;
                node.port.onmessage = function (event) {
                    if (!pipeline.closed) sendAudioChunk(ctx.sampleRate, event.data);
                };
                source.connect(node);
                node.connect(ctx.destination); // the processor writes silence; this keeps it running
                return ctx.resume();
            }).catch(function (error) {
                console.warn('[host] audio pipeline', error);
                stopAudioPipeline();
            });
        } catch (error) {
            console.warn('[host] audio pipeline', error);
            stopAudioPipeline();
        }
    }

    function sendAudioChunk(sourceRate, samples) {
        var dc = host.audioDc;
        if (!dc || dc.readyState !== 'open' || !samples || !samples.length) return;
        if (dc.bufferedAmount > 512 * 1024) return;

        var ratio = sourceRate / AUDIO_SAMPLE_RATE;
        if (ratio < 1) return; // host runs below 24 kHz: skip instead of upsampling
        var outLength = Math.floor(samples.length / ratio);
        if (outLength < 1) return;

        var out = new Int16Array(outLength);
        for (var i = 0; i < outLength; i++) {
            var pos = i * ratio;
            var i0 = Math.floor(pos);
            var i1 = Math.min(i0 + 1, samples.length - 1);
            var frac = pos - i0;
            var sample = samples[i0] * (1 - frac) + samples[i1] * frac;
            if (sample > 1) sample = 1; else if (sample < -1) sample = -1;
            out[i] = sample < 0 ? sample * 32768 : sample * 32767;
        }

        try { dc.send(out.buffer); } catch (error) { /* channel closing */ }
    }

    function stopAudioPipeline() {
        var pipeline = host.audio;
        host.audio = null;
        if (!pipeline) return;

        pipeline.closed = true;
        try {
            if (pipeline.node) {
                pipeline.node.port.onmessage = null;
                pipeline.node.disconnect();
            }
        } catch (error) { /* already disconnected */ }
        try { if (pipeline.source) pipeline.source.disconnect(); } catch (error) { /* already disconnected */ }
        try { pipeline.ctx.close(); } catch (error) { /* already closed */ }
        try { URL.revokeObjectURL(pipeline.workletUrl); } catch (error) { /* ignore */ }
    }

    /* ---------- Wiring ---------- */

    function init() {
        el.hostSession.value = newSessionId();
        el.hostPin.value = newPin();
        if (USE_DEMO_SOURCE) $('demo-note').classList.remove('hidden');

        el.hostSession.addEventListener('input', function () {
            var upper = el.hostSession.value.toUpperCase();
            if (upper !== el.hostSession.value) el.hostSession.value = upper;
        });
        el.btnNewSession.addEventListener('click', function () {
            el.hostSession.value = newSessionId();
        });
        el.btnNewPin.addEventListener('click', function () {
            el.hostPin.value = newPin();
        });
        el.hostForm.addEventListener('submit', function (event) {
            event.preventDefault();
            startHost();
        });
        el.btnStop.addEventListener('click', function () {
            stopHost();
            el.hostSession.focus({ preventScroll: true });
        });
        el.copySession.addEventListener('click', function () {
            copyText(host.sessionId, el.copySession);
        });
        el.copyPin.addEventListener('click', function () {
            copyText(host.pin, el.copyPin);
        });

        socket.on('connect', function () {
            if (connectedOnce && host.active && host.registered) reRegister();
            connectedOnce = true;
        });

        socket.on('disconnect', function () {
            if (!host.active) return;
            teardownPeer();
            setHostStatus('error', 'Sunucu bağlantısı koptu · yeniden bağlanılıyor…');
        });

        socket.on('client_connected', function () {
            if (!host.active) return;
            teardownPeer();
            resetInputLog();
            host.framesSent = 0;
            host.frameTimes = [];
            setHostStatus('waiting', 'Viewer bağlandı · offer bekleniyor…');
        });

        socket.on('client_disconnected', function () {
            if (!host.active) return;
            teardownPeer();
            el.statFps.textContent = '0 FPS';
            setHostStatus('waiting', 'Viewer ayrıldı · yeniden bekleniyor…');
        });

        socket.on('webrtc_offer', function (data) {
            if (!host.active || !data) return;
            handleOffer(data);
        });

        socket.on('webrtc_ice_candidate', async function (candidate) {
            if (!host.active || !candidate || !host.pc) return;
            if (!host.remoteDescriptionSet) {
                host.pendingCandidates.push(candidate);
                return;
            }
            try {
                await host.pc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch (error) { /* candidate arrived after the peer went away */ }
        });

        socket.on('remote_input', function (evt) {
            if (host.active) handleInputEvent(evt);
        });

        window.addEventListener('pagehide', function () {
            if (host.stream) stopStream(host.stream);
        });
    }

    init();
})();
