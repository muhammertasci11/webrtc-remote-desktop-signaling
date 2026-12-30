# Security Policy

## Supported versions

Security fixes land on the `master` branch. Please reproduce a problem on the latest `master` before reporting it.

## Reporting a vulnerability

Please do not open a public issue for a vulnerability.

Use GitHub's private vulnerability reporting on this repository: open the **Security** tab and choose **Report a vulnerability**. If that option is unavailable, open a minimal issue asking for a private contact channel, without technical details or exploit steps.

Include the affected page or event (for example `/host`, `join_session`, the `input` data channel), steps to reproduce, the impact you expect and, if you have one, a suggested fix. We will acknowledge the report as soon as possible and keep you updated until it is resolved.

## Scope and design

WebRTC Remote Desktop is a compact reference implementation of a WebRTC signaling relay with a browser host and a browser viewer. It is built to be read, run locally and deployed behind your own HTTPS proxy if you need it. This is the security model as shipped:

- **PIN is the only access control.** `register_host` stores a session id, PIN and resolution in memory; `join_session` compares the PIN with `!==`. There are no accounts, tokens, allow-lists or per-IP rate limits. Anyone who knows or guesses a live session id and its PIN can join it as the viewer (and, while the host's page is open, displace an existing viewer).
- **Lockout is per session and in memory.** Five wrong PINs inside 60 seconds lock that session for 30 seconds; a correct PIN resets the counters. A restart clears everything, and an attacker can create their own sessions freely until the 500-session cap is reached.
- **PINs are never logged by the server.** `server.js` logs the session id and resolution on registration and the session id on join/disconnect; it does not print PINs, SDP bodies or ICE candidates. The host page shows the PIN on screen by design and copies it to the clipboard only when the host presses **Kopyala**.
- **CORS is open by default.** `ALLOWED_ORIGIN` defaults to `*` for both HTTP and Socket.IO. Set it to the exact origin that loads the client before exposing the relay publicly.
- **No TLS termination and no persistence.** The process speaks plain HTTP on `PORT` (default 3000). Sessions, lockout counters and socket ids live in one in-memory `Map` (max 500 sessions) and vanish on restart. Put the service behind an HTTPS reverse proxy; browsers only expose `getDisplayMedia` in a secure context.
- **STUN only, no TURN.** ICE uses `stun.l.google.com:19302`. The relay forwards SDP and ICE candidates between the host and viewer of the same session (`webrtc_offer`, `webrtc_answer`, `webrtc_ice_candidate`) and never sees media frames. Peer-to-peer traffic is encrypted by DTLS-SRTP/SCTP as provided by WebRTC.
- **One viewer per session.** A successful second join replaces the first viewer, which receives `replaced`. If the host re-registers over a live session, the attached viewer is notified the same way. A host re-registering under a new id leaves (and notifies) its old session.
- **Input is data, not OS control.** The viewer sends mouse, wheel, touch and keyboard events over the `input` data channel (or `remote_input` on the socket while that channel opens). The browser host logs the last events and mirrors the pointer on its preview; it cannot and does not inject input into the operating system. A desktop agent that does so is not part of this repository.
- **URL prefill.** `/?session=CODE&pin=123` fills the viewer form and immediately removes both parameters from the address bar with `history.replaceState`. The PIN is still visible to the browser's own history and any intermediary that saw the original request, so treat such links as short-lived.
- **Socket.IO limits.** `maxHttpBufferSize` is 10 MB; `pingTimeout` 30 s and `pingInterval` 10 s. The server does not rate-limit connections or events.
- **Demo source.** `/host?source=demo` replaces screen capture with a generated canvas test pattern and a silent audio track. It touches no screen content and is the intended path for screenshots, GIFs and tests.
- **Documentation site.** `docs/` on GitHub Pages is static HTML, CSS, JavaScript and images. It accepts no Socket.IO connections and contains no relay endpoint.

### Known limitations, not vulnerabilities

The following are documented in the README and are known:

- PIN-only authentication with an in-memory lockout that resets on restart, and a 500-session cap that can be filled by anyone;
- `ALLOWED_ORIGIN=*` by default, no TLS termination and no rate limiting in the process itself;
- STUN-only ICE, so some network pairs cannot connect, and one viewer per session by design;
- the browser host logging and drawing viewer input without injecting it into the operating system;
- `?session=&pin=` links being visible in browser history or server logs if you share them.

A report that shows a new way to use any of these is welcome, especially with a concrete fix, but it will be treated as hardening work rather than an undisclosed vulnerability. Bypassing the PIN check, escaping the session isolation between two sessions, causing the relay to forward signaling to the wrong peer, or making the host page execute injected input as script are in scope.

### Out of scope

Vulnerabilities in browsers, Socket.IO, Express or hosting providers themselves; findings that require the attacker to already control the server, the host's machine, the host's browser or the viewer's browser; denial of service by simply opening many sessions or sending many events (see the limits above); and reports produced only by automated scanners without a demonstrated impact on this project.
