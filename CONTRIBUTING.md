# Contributing to WebRTC Remote Desktop

Bug reports, protocol questions and pull requests are welcome. Turkish and English are both fine.

## Issues

- Search the [existing issues](https://github.com/muhammertasci11/webrtc-remote-desktop-signaling/issues) before opening a new one.
- Say how you ran it: local `npm start` (default port 3000), a custom `PORT`, or the demo source at `/host?source=demo`. There is no hosted relay to compare against.
- Include browser and version, which page you were on (`/` viewer or `/host`), the relay's console output and the browser console if there is an error. Remove PINs, real session ids and any personal screen content first.
- For connection problems, mention whether both peers were on the same machine or network, and what `chrome://webrtc-internals` (or the browser's equivalent) says about ICE — symmetric NATs and UDP-blocking firewalls are expected to fail without TURN.
- Please do not open a public issue for a security problem. Follow [SECURITY.md](SECURITY.md) instead.

## Development setup

Requirements: Node.js 18 or newer. Nothing is compiled.

```bash
git clone https://github.com/muhammertasci11/webrtc-remote-desktop-signaling.git
cd webrtc-remote-desktop-signaling
npm install
npm start                 # http://localhost:3000
```

- `PORT` changes the port; `ALLOWED_ORIGIN` changes the CORS origin for HTTP and Socket.IO (default `*`).
- `http://localhost:3000/host` is the browser host, `http://localhost:3000/` the viewer, `GET /healthz` the health JSON.
- `getDisplayMedia` only works in a secure context. `localhost` is fine; to test the host from another device, put it behind HTTPS or a tunnelled HTTPS URL.
- `?source=demo` on `/host` streams a generated 1280×720 canvas test pattern with a silent audio track. Use it for screenshots, GIFs and tests — do not commit captures of real desktops.
- Never commit `node_modules/`, `.env` files, or private screenshots.

## Project layout and contracts

| Path | Notes |
|---|---|
| `server.js` | Express app, Socket.IO server, the in-memory session `Map`, validation, lockout, `/host`, `/healthz` |
| `public/index.html`, `public/viewer.js` | Viewer: join form, peer connection, data channels, frame rendering, audio, input capture |
| `public/host.html`, `public/host.js` | Host: capture, demo source, JPEG loop, audio pipeline, input log and pointer overlay |
| `public/style.css` | Shared design tokens and both layouts |
| `render.yaml` | Render Blueprint (build, start, health check) |
| `docs/` | The static GitHub Pages site (`index.html` with EN/TR, `shots/`, `og.png`, `icon.png`) |

When you change behaviour, keep these contracts in step:

- **Socket.IO events and their payloads.** `register_host`, `join_session`, `client_connected`, `client_disconnected`, `host_disconnected`, `replaced`, `webrtc_offer`, `webrtc_answer`, `webrtc_ice_candidate`, `remote_input`. The README event table is the reference; change it with the code.
- **Data channel labels and payloads.** `video` carries a headerless JPEG `ArrayBuffer`, `audio` carries mono Int16 PCM at 24 kHz resampled from each AudioWorklet render quantum, `input` carries JSON objects `{ type, ... }`. The viewer is always the offerer and creates all three channels.
- **Server-side messages are Turkish** and the pages display them as-is (`Oturum bulunamadı! …`, `Hatalı PIN kodu!`, `Çok fazla hatalı deneme. N saniye sonra tekrar dene.`). Keep that wording in sync with `public/viewer.js` and `public/host.js` if you change it.
- **Constants live at the top of `public/host.js`** (`MAX_CAPTURE_WIDTH`, `TARGET_FPS`, `JPEG_QUALITY`, `MAX_FRAME_BYTES`, `MAX_BUFFERED_BYTES`, `AUDIO_SAMPLE_RATE`) and `server.js` (`SESSION_ID_PATTERN`, PIN lengths, `MAX_SESSIONS`, lockout timings). If a change moves one of these numbers, update both READMEs and `docs/index.html`.

## Media pipeline changes

- Keep frame payloads under the 256 KB cap and the 1 MB `bufferedAmount` pause unless you are deliberately changing the documented limits. Dropping frames is preferred over building latency.
- The video encode loop keeps at most one `toBlob` in flight; do not stack timers.
- Audio is optional: the pipeline must stay silent and harmless when the captured source has no audio track, when `AudioWorklet` is missing, or when the device samples below 24 kHz.
- The host page must keep stating that viewer input is logged, not injected into the OS. Do not add code that pretends otherwise.
- Do not add a TURN server, analytics, external fonts or a CDN script to the pages as a drive-by change; the client is intentionally self-contained and loaded from the same origin.

## UI changes

- The app interface is Turkish; the documentation landing page is English with a Turkish toggle (`data-t` keys and the `TR` dictionary in `docs/index.html`). Add both.
- Use the CSS custom properties in `public/style.css` for the app and those at the top of `docs/index.html` for the landing; do not hard-code colours that bypass the palette.
- Every interactive control needs a visible keyboard focus state and an accessible name. Errors use `role="alert"`, status text uses `aria-live`, and dialogs (the lost overlay, the screenshot lightbox) must manage focus.
- Respect `prefers-reduced-motion`; do not add motion that carries information on its own.
- Include a before/after screenshot or a short clip in the pull request when the layout changes. Capture it from `/host?source=demo`, never a real desktop.

## Documentation site

`docs/` is plain HTML, CSS and JavaScript in one file with no external requests. If you add a screenshot:

- store it under `docs/shots/` and reference it with a relative path;
- give it a real `width` and `height`, a meaningful `alt`, and a `data-t-alt` key with its Turkish translation;
- add a caption entry to the `TR` dictionary if you add a `data-t` key anywhere.

After changing `docs/index.html`, open it locally (any static server over `docs/`, or `python -m http.server -d docs`) and check the English and Turkish views, the 390 px layout, the lightbox and the reduced-motion rendering.

## Pull requests

- Open an issue first for larger changes, then keep the pull request focused on one subject.
- Describe what changed and how you tested it; include the commands you ran and, for UI changes, screenshots.
- Run `node --check server.js public/viewer.js public/host.js` (or your editor's syntax check) before opening a PR. There is no test runner in the repository; if you add one, say what it covers.
- Do not commit PINs, real session ids, screen recordings of a desktop, or `node_modules/`.
- Changes to the access-control model (PIN rules, lockout, CORS, session cap) must update `SECURITY.md` in the same pull request.
- By contributing, you agree that your changes are licensed under the MIT license.
