<div align="center">

<img src="docs/icon.png" width="96" height="96" alt="WebRTC Remote Desktop" />

# WebRTC Remote Desktop

**Your screen, straight to the other browser. A Socket.IO relay for the handshake, then JPEG frames, 24 kHz PCM audio and input events over WebRTC data channels — no media server in the path.**

[![License: MIT](https://img.shields.io/github/license/muhammertasci11/webrtc-remote-desktop-signaling?style=flat-square&label=license)](LICENSE)
![Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-3c873a?style=flat-square&logo=nodedotjs&logoColor=white)
![Socket.IO 4.8](https://img.shields.io/badge/Socket.IO-4.8-010101?style=flat-square&logo=socketdotio&logoColor=white)
![Express 4.22](https://img.shields.io/badge/Express-4.22-000000?style=flat-square&logo=express&logoColor=white)
![No build step](https://img.shields.io/badge/client-no%20build%20step-8bb8ff?style=flat-square)
![Data channels](https://img.shields.io/badge/channels-video%20%C2%B7%20audio%20%C2%B7%20input-f6b73c?style=flat-square)

[Documentation](https://muhammertasci11.github.io/webrtc-remote-desktop-signaling/) &nbsp;·&nbsp; [Source](https://github.com/muhammertasci11/webrtc-remote-desktop-signaling) &nbsp;·&nbsp; [Issues](https://github.com/muhammertasci11/webrtc-remote-desktop-signaling/issues) &nbsp;·&nbsp; [Security](SECURITY.md)

**English** &nbsp;·&nbsp; [Türkçe](README.tr.md)

</div>

<p align="center">
  <img src="docs/shots/demo.gif" width="880" alt="Animated demo: the viewer connects with a session code and PIN, the live 1280×720 stream arrives with a moving pointer and input events, and the host-stopped overlay appears when the host ends the session." />
</p>

<p align="center"><sub>Recorded from the local server: connect screen, live frames over the <code>video</code> channel, input events, then the lost overlay when the host stops. The host used the built-in demo source (<code>/host?source=demo</code>) so no personal desktop is shown.</sub></p>

A browser host captures a screen, window or tab with `getDisplayMedia`, converts every frame to a JPEG and writes it onto a WebRTC data channel. The viewer joins from the same site with a session code and PIN, decodes the frames into an `<img>`, plays PCM audio with Web Audio, and can send mouse, wheel, touch and keyboard events back on a third data channel. Node.js, Express and Socket.IO carry the SDP offer, the answer and trickled ICE candidates — and nothing else. Frames and audio never touch the server.

The interface is Turkish. The documentation site is English and Turkish. A single process serves both pages; there is no bundler, framework, database or media server in the tree.

> **Official links**
>
> - Documentation and screenshots: [muhammertasci11.github.io/webrtc-remote-desktop-signaling](https://muhammertasci11.github.io/webrtc-remote-desktop-signaling/)
> - Source: [github.com/muhammertasci11/webrtc-remote-desktop-signaling](https://github.com/muhammertasci11/webrtc-remote-desktop-signaling)
> - **No relay is hosted for this repository.** The GitHub Pages site is static documentation; it accepts no Socket.IO connections. Run `npm start` locally or deploy the Node service yourself ([`render.yaml`](render.yaml) is included).

## Why WebRTC Remote Desktop

- **The relay only signs the session.** `register_host`, `join_session`, an SDP offer, an answer and ICE candidates. Everything the user actually sees and hears travels peer to peer on `RTCPeerConnection` data channels.
- **A real host, not just a viewer.** `/host` asks the browser for a display stream with `getDisplayMedia`, caps it at 1280 px wide, encodes one JPEG at a time at quality 0.62 on a 12 FPS timer, drops frames over 256 KB and pauses while `bufferedAmount` is above 1 MB.
- **Optional audio, done properly.** When the captured source includes an audio track, an `AudioWorklet` taps it, the samples are resampled linearly to 24 000 Hz mono Int16 and sent on an unordered `audio` channel; the viewer schedules each chunk back to back on a 24 kHz `AudioContext`.
- **Input that loops back to the host.** Mouse, wheel, touch and keyboard events from the viewer are scaled from the displayed image box to the host resolution and logged on the host page, with a pointer overlay on the preview. While the channel is still negotiating they fall back to `remote_input` over Socket.IO.
- **Honest about the last mile.** A browser host cannot inject input into the operating system. Events are logged and drawn, and both the host page and this README say so; OS-level control would need a desktop agent that is not part of this repository.
- **A viewer built for real connections.** `?session=&pin=` prefill with URL cleanup, view-only mode, fullscreen, live FPS and resolution, a keyboard hand-off shortcut (F6), an in-page lost overlay with reconnect, and a mobile layout with no horizontal overflow.
- **Hardened where it is cheap to be.** Duplicate session ids are rejected, PINs are never logged, five wrong PINs inside 60 seconds lock the session for 30 seconds, and the session registry is capped at 500 entries.
- **Three dependencies, zero build step.** `express`, `socket.io` and `cors`. The client is plain HTML, CSS and JavaScript served from `public/`.

## Quick start

1. **Install and start** — Node.js 18 or newer:

   ```bash
   git clone https://github.com/muhammertasci11/webrtc-remote-desktop-signaling.git
   cd webrtc-remote-desktop-signaling
   npm install
   npm start          # http://localhost:3000
   ```

2. **Open the host** at `http://localhost:3000/host`. A session code (`PC-` plus four characters) and a six-digit PIN are already filled in; keep them or press **Yeni kod** / **Yeni PIN**. Add `?source=demo` to the URL to stream a generated test pattern without picking a screen.
3. **Start sharing** — press **Ekranı seç ve yayına başla** and pick a screen, window or tab in the browser's picker. The preview on the right begins to update and the status chip turns to **Canlı yayın** once a viewer connects.
4. **Join from the viewer** at `http://localhost:3000/` in another browser or device on the same network: enter the session id and PIN (or open `/?session=PC-XXXX&pin=123456`), optionally tick **Sadece görüntüle**, and press **Bağlan**.
5. **Try the input path** — move, click, scroll and type over the stream. The host's **Viewer girdileri** panel logs each event and the pointer dot follows the viewer.

> `getDisplayMedia` only works in a secure context: `http://localhost` is fine, but a host on another machine needs HTTPS. Two tabs in one browser can be enough for a local test.

## Run it

| Where | What you get |
|---|---|
| **Local server** (`npm start`) | Viewer at `/`, browser host at `/host`, health JSON at `/healthz` — everything in the screenshots |
| **Demo source** (`/host?source=demo`) | A 1280×720 canvas test pattern with a silent audio track, streamed through the same pipeline without screen capture |
| **Hosted relay** | None. This repository has no public deployment; the [documentation site](https://muhammertasci11.github.io/webrtc-remote-desktop-signaling/) is static and says so on the page |
| **Documentation site** | The landing page on GitHub Pages: topology diagram, protocol table, screenshots, demo GIF, deploy notes |

```mermaid
flowchart LR
    V["Viewer<br/>/ · browser"] -- "join_session {id, pin}" --> R["Relay<br/>Express + Socket.IO<br/>in-memory Map"]
    R -- "client_connected" --> H["Host<br/>/host · browser"]
    V -- "offer · ICE" --> R
    R -- "offer · ICE" --> H
    H -- "answer · ICE" --> R
    R -- "answer · ICE" --> V
    H == "video: JPEG frames<br/>audio: PCM 24 kHz" ==> V
    V == "input: JSON events" ==> H
```

## How it works

- **Register** — the host page picks a session id and PIN with `crypto.getRandomValues`, calls `getDisplayMedia`, scales the capture down to at most 1280 px wide with even dimensions and emits `register_host` with that encoded resolution. The relay validates the id (`^[A-Z0-9._-]{2,32}$`), the PIN (4–64 characters), rejects an id already owned by a different socket, clamps any resolution to 1–7680 × 1–4320 (default 1920×1080) and caps the registry at 500 sessions.
- **Join** — the viewer emits `join_session`. On success the relay attaches the socket as the session's only viewer, replies with the host resolution and emits `client_connected` to the host. A second viewer replaces the first and the displaced socket receives `replaced`.
- **Offer and answer** — the viewer is always the offerer. It creates the peer connection with a single STUN server (`stun.l.google.com:19302`), opens the `video`, `audio` and `input` data channels and sends `webrtc_offer`. The host sets it as the remote description, answers with `webrtc_answer`, and both sides trickle `webrtc_ice_candidate` messages. Candidates that arrive before the remote description are queued and applied afterwards.
- **Stream** — the host's capture loop draws the current video frame into a 1280-px-wide canvas every ~83 ms, exports `canvas.toBlob('image/jpeg', 0.62)`, skips the frame if it is larger than 256 KB or if `videoDc.bufferedAmount` is over 1 MB, otherwise sends the ArrayBuffer. The viewer swaps an object URL into `#remote-screen` and counts frames in a one-second window.
- **Audio** — if the captured stream has an audio track, an `AudioWorklet` (`pcm-tap`) posts every 128-sample Float32 render quantum to the page; the host resamples it linearly to 24 000 Hz mono Int16 (skipping the stream when the device runs below 24 kHz) and sends the buffer on the `audio` channel while it is under 512 KB buffered. The viewer creates a 24 kHz `AudioContext` and schedules each `AudioBufferSourceNode` at the end of the previous one.
- **Input** — the viewer listens on the image for `mousemove`, `mousedown`, `mouseup`, `contextmenu`-safe `scroll` and touch events, and on the window for `keydown` / `keyup`; coordinates are mapped from the image's bounding box to the host resolution. Events go over the `input` channel when it is open, otherwise through `remote_input` on the socket. The host logs the last six events and moves the pointer dot on the preview.
- **Teardown** — stopping the host closes the peer connection and every channel; the relay deletes the session and sends `host_disconnected` to the viewer, which shows the in-page lost overlay. A viewer disconnect sends `client_disconnected`, and the host resets its peer so the next viewer starts clean.
- **Reconnect** — **Yeniden bağlan** keeps the session id, clears the PIN, focuses the PIN field and re-registers the socket handlers, so the viewer can join again as soon as a host is live.

## Features

| Feature | What it does |
|---|---|
| **Browser host page** | `/host`: generated code and PIN, copy buttons, live preview canvas, FPS / frame / audio counters, stop button, input log |
| **Demo source** | `/host?source=demo` streams a generated 1280×720 test pattern with a silent audio track — the recording path used for the screenshots and GIF |
| **Browser viewer** | `/`: session id + PIN form, view-only switch, validation, error banner, fullscreen, live stats, lost overlay with reconnect |
| **Three data channels** | `video` (ordered, binary JPEG), `audio` (unordered, binary PCM), `input` (ordered, JSON) |
| **Backpressure-aware video** | One encode in flight, 12 FPS timer, 256 KB frame cap, pause above 1 MB of buffered data |
| **24 kHz mono audio** | AudioWorklet tap, linear resampling, 20 ms chunks, Web Audio scheduling, skipped when the source is below 24 kHz |
| **Input events** | `mousemove`, `mousedown`, `mouseup`, `scroll`, touch-to-click, `keydown`, `keyup`; socket fallback while the channel opens |
| **Viewer controls** | View-only mode, fullscreen, **Bağlantıyı kes**, F6 hands keyboard focus to the disconnect button |
| **Session hardening** | Session id regex, PIN length, duplicate id rejection, 5-failure / 60 s lockout for 30 s, 500-session cap, PINs never logged |
| **URL prefill** | `/?session=CODE&pin=123456` fills the form, then `history.replaceState` removes both parameters from the address bar |
| **Operations** | `GET /healthz` returns `{ status, sessions, uptime }`; `render.yaml` Blueprint for Render; `ALLOWED_ORIGIN` and `PORT` env vars |
| **Accessible markup** | Skip links, `aria-live` status regions, `role="alert"` errors, focus management, labelled controls, reduced-motion CSS |

## Screenshots

| Viewer — live session | Host — live session |
|:--:|:--:|
| ![Viewer live](docs/shots/viewer-live.png) | ![Host live](docs/shots/host-live.png) |

| Viewer — connect | Host — setup |
|:--:|:--:|
| ![Viewer connect](docs/shots/viewer-connect.png) | ![Host setup](docs/shots/host-setup.png) |

| Viewer — lost overlay | Host — waiting for a viewer |
|:--:|:--:|
| ![Viewer lost overlay](docs/shots/viewer-lost.png) | ![Host waiting](docs/shots/host-waiting.png) |

| Viewer — validation error | Viewer — mobile live (390×844) |
|:--:|:--:|
| ![Viewer error](docs/shots/viewer-error.png) | ![Viewer mobile live](docs/shots/viewer-live-mobile.png) |

<sub>Captured from the local server on port 3210 with Playwright Chromium. The host was running the demo source. Desktop shots are 1280 px wide; the mobile shots were captured at 390×844 (2×) and stored 520 px wide as <code>docs/shots/viewer-mobile.png</code> and <code>viewer-live-mobile.png</code>. The interface is Turkish.</sub>

## Architecture

| File | Responsibility |
|---|---|
| `server.js` | Express app, Socket.IO server, session registry, signaling relays, `/host` and `/healthz` routes, validation and lockout |
| `public/index.html` | Viewer page: connect card, viewer shell, lost overlay |
| `public/viewer.js` | Viewer logic: join, peer connection, data channels, frame rendering, audio playback, input capture, reconnect |
| `public/host.html` | Host page: setup form, live code tiles, preview canvas, input log |
| `public/host.js` | Host logic: capture, demo source, JPEG loop, audio pipeline, peer handling, input log and pointer overlay |
| `public/style.css` | Shared design tokens, viewer and host layouts, responsive rules, reduced-motion handling |
| `render.yaml` | Render Blueprint: `npm ci`, `node server.js`, health check `/healthz` |
| `docs/` | Static documentation site for GitHub Pages (landing page, OG image, icon, screenshots, GIF) |

**HTTP routes**

| Route | Purpose |
|---|---|
| `GET /` | Viewer page (`public/index.html`) |
| `GET /host` | Browser host page (`public/host.html`) |
| `GET /healthz` | JSON health: `status`, `sessions`, `uptime` |
| `GET /socket.io/socket.io.js` | Socket.IO client, served by the server itself |

**Socket.IO events**

| Event | Direction | Purpose |
|---|---|---|
| `register_host` | host → relay | Store session id, PIN and resolution; reject a duplicate id from another socket and enforce the 500-session cap |
| `join_session` | viewer → relay | Check PIN and lockout, attach the viewer as the only client, notify the host |
| `client_connected` | relay → host | A viewer is waiting; the host resets any previous peer and waits for an offer |
| `client_disconnected` | relay → host | The viewer left; the host closes its peer connection |
| `host_disconnected` | relay → viewer | The host socket dropped and the session was deleted |
| `replaced` | relay → viewer | A second viewer joined, or the host re-registered over the live session |
| `webrtc_offer` | viewer → host | SDP offer from the viewer's peer connection |
| `webrtc_answer` | host → viewer | SDP answer from the host's peer connection |
| `webrtc_ice_candidate` | both ways | Trickled ICE candidates, queued until the remote description is applied |
| `remote_input` | viewer → relay → host | Input fallback while the `input` data channel is not open yet |

`register_host` and `join_session` use Socket.IO acknowledgements: `{ success: true, ... }` or `{ success: false, message }` with a Turkish message that the page shows as-is. Relay events are only forwarded between the current host socket and the current viewer socket of the same session.

## Data channels and limits

| Channel | Label | Ordering | Payload |
|---|---|---|---|
| Video | `video` | Ordered, reliable | Headerless JPEG `ArrayBuffer` |
| Audio | `audio` | Unordered | Mono Int16 PCM, 24 000 Hz |
| Input | `input` | Ordered | JSON event objects |

| Limit | Value | Where |
|---|---|---|
| Capture width | 1280 px max, even dimensions | `MAX_CAPTURE_WIDTH` in `public/host.js` |
| Frame rate | 12 FPS timer (measured ~12–13 FPS locally) | `TARGET_FPS` |
| JPEG quality | 0.62 | `JPEG_QUALITY` |
| Frame size cap | 256 KB — larger frames are dropped | `MAX_FRAME_BYTES` |
| Video backpressure | Pause sending above 1 MB buffered | `MAX_BUFFERED_BYTES` |
| Audio | 24 000 Hz mono Int16; skipped below 24 kHz source; paused above 512 KB buffered | `AUDIO_SAMPLE_RATE` |
| Media path | STUN only — `stun.l.google.com:19302`, no TURN | `STUN_SERVERS` |
| Socket.IO buffer | 10 MB `maxHttpBufferSize`, 10 s ping interval, 30 s ping timeout | `server.js` |
| Sessions | 500 in the in-memory `Map` | `MAX_SESSIONS` |
| PIN | 4–64 characters, never logged | `MIN_PIN_LENGTH` / `MAX_PIN_LENGTH` |
| Lockout | 5 wrong PINs inside 60 s → 30 s lock | `MAX_JOIN_FAILURES` |

The input channel carries: `{ type: 'mousemove', x, y }`, `{ type: 'mousedown' | 'mouseup', x, y, button }`, `{ type: 'scroll', deltaY }` (`1` up, `-1` down) and `{ type: 'keydown' | 'keyup', key, code }`. Touch events on the stream are translated to `mousemove` + left `mousedown` / `mouseup` pairs.

## Deploy and build from source

Requires Node.js 18 or newer. Nothing is compiled; `npm ci` installs `express`, `socket.io` and `cors`.

```bash
git clone https://github.com/muhammertasci11/webrtc-remote-desktop-signaling.git
cd webrtc-remote-desktop-signaling
npm ci
PORT=3000 npm start
```

| Variable | Default | Effect |
|---|---|---|
| `PORT` | `3000` | HTTP and Socket.IO port |
| `ALLOWED_ORIGIN` | `*` | CORS origin for HTTP and Socket.IO; set it to the exact origin that loads the client before exposing the relay |

[`render.yaml`](render.yaml) describes a single Render web service (`npm ci`, `node server.js`, health check `/healthz`, `ALLOWED_ORIGIN=*`). Any host that runs `node server.js` and keeps WebSocket upgrades open can carry Socket.IO; a platform that only proxies plain HTTP will not. Two things are outside the repository:

- **HTTPS.** Browsers only expose `getDisplayMedia` in a secure context, so a public host must be served over HTTPS (Render and most PaaS providers terminate TLS for you).
- **TURN.** There is no TURN server bundled. Direct media needs reachable UDP; symmetric NATs and UDP-blocking firewalls may require your own TURN configuration inside `STUN_SERVERS`-style `iceServers`.

To publish the documentation site yourself, push the repository and set GitHub Pages to serve the `docs/` folder on `master`; `docs/.nojekyll` keeps Jekyll out of the way.

## Security and limitations

The relay is a compact reference implementation, not a hardened remote-support product. In short:

- **PIN-only access control.** No accounts, no TLS termination, no per-IP rate limit. `ALLOWED_ORIGIN` defaults to `*`.
- **Lockout is in memory.** Five wrong PINs in 60 seconds lock that session for 30 seconds; a restart clears every counter.
- **No OS-level control from the host page.** Viewer input is logged and drawn; nothing is injected into the operating system.
- **One viewer per session.** A new join replaces the previous viewer (`replaced`). Re-registering the host over a live session also detaches the viewer.
- **STUN only.** Without TURN some network pairs cannot connect.
- **No persistence.** Sessions live in one process `Map`; restarting the server drops them all.

The full model, the known limitations list and the private reporting channel are in [SECURITY.md](SECURITY.md).

## FAQ

**Is there a live demo I can open right now?** No. No relay is hosted for this repository; the GitHub Pages site is static documentation. Locally, `npm start` gives you both pages in under a minute, and `/host?source=demo` streams a test pattern without sharing a real screen.

**Do I need two machines?** No. Two tabs of the same browser on `http://localhost:3000` work. To test across devices, the viewer needs to reach your machine on the network (for example through your LAN address on plain HTTP is *not* enough for capture — the host page must stay on `localhost` or HTTPS).

**Why does the host page say input is not injected?** Because a browser tab cannot move the operating system's pointer or send keystrokes. The viewer's events arrive on the host and are shown in the log and as a pointer on the preview. Automating the OS would need a native agent; it is deliberately out of scope here.

**How is audio captured?** Only when the browser offers an audio track for the chosen source (tab audio, or system audio where the OS and browser support it). The AudioWorklet taps it, resamples to 24 kHz mono, and skips the stream if the device rate is below 24 kHz. Silent or absent track means no `audio` chunks.

**What happens when the connection is lost?** The viewer stops receiving frames and shows the lost overlay. **Yeniden bağlan** keeps the session code, clears the PIN and focuses it, so you can rejoin as soon as the host is live again. On the host side, a dropped socket reports **Sunucu bağlantısı koptu** and re-registers the session when Socket.IO reconnects, as long as the host is still streaming.

**Which browsers?** Current Chromium-based browsers and Firefox for the host and viewer; Safari is not tested. The viewer keeps frames in `createObjectURL` + `<img>` and audio in a 24 kHz Web Audio context, in plain ES5-style JavaScript with no build step; the host needs `getDisplayMedia`, `canvas.toBlob` and `AudioWorklet`.

**Can I point it at a TURN server?** Not without editing code: the ICE configuration is a single `STUN_SERVERS` constant in `public/host.js` and `public/viewer.js`.

**Can more than one viewer watch?** No. The session stores one `clientSocketId`; a new join replaces the old viewer and tells it `replaced`.

**How does the demo GIF avoid showing a desktop?** It was recorded from `/host?source=demo` in headless Chromium on localhost. The demo source is a canvas animation that is captured through the normal `getDisplayMedia`-less code path.

## Roadmap

No release schedule. Known gaps, roughly in priority order:

- **A desktop host agent** (outside the browser) that can inject input, for end-to-end remote control.
- **TURN / ICE configuration via env** instead of a hard-coded STUN list.
- **Per-IP rate limiting and lockout persistence** in front of the relay.
- **WebSocket transport fallback docs** for PaaS platforms that only proxy polling.
- **Viewer-side quality controls** (request a lower frame rate or pause video while keeping audio).
- **An optional visual-regression test** around the landing page and viewer in CI.

Ideas and bug reports are tracked in [Issues](https://github.com/muhammertasci11/webrtc-remote-desktop-signaling/issues).

## Contributing

Pull requests and bug reports are welcome; Turkish and English are both fine. Keep each pull request focused, say how you tested it, and include a screenshot for UI changes. The relay protocol in `server.js` and the event names in `public/viewer.js` / `public/host.js` are shared contracts — change both sides together and note it in the pull request. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, style and the pull-request checklist.

## Languages

These docs ship in two languages.

**English** &nbsp;·&nbsp; [Türkçe](README.tr.md)

## Author

**[Muhammer Taşçı](https://muhammertasci11.github.io/)** — Mechatronics Engineering student, software and automation developer.

## License

MIT — see [LICENSE](LICENSE).
