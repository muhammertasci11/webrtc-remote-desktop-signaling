# Remote Desktop — WebRTC signaling

A screen-sharing relay for the browser. The host opens the page, the server hands it a session code and a PIN, and a second browser that knows both is connected straight to it. Video, audio and input travel peer to peer; this server only carries the handshake.

No account, no database, no media server. One process and two open tabs.

## How a session works

```
host browser                       relay                       viewer browser
     │                               │                               │
     ├── register_host {sessionId,pin} ──▶  session registry          │
     │                               │                               │
     │                               │  ◀── join_session {sessionId,pin}
     │  ◀──── client_connected ──────┤                               │
     ├── webrtc_offer ───────────────▶ ──────────────────────────────▶ │
     │  ◀───────────────────────────────────── webrtc_answer ────────┤
     ├── webrtc_ice_candidate ⇄ relay ⇄ webrtc_ice_candidate          │
     │                               │                               │
     └═══════════════════ direct peer-to-peer stream ═════════════════┘
```

The server keeps one `Map` of live sessions. `register_host` stores the socket id, the PIN and the host resolution; `join_session` checks the PIN, attaches the viewer and tells the host to start the offer. After that `webrtc_offer`, `webrtc_answer` and `webrtc_ice_candidate` are forwarded to whichever side did not send them.

`remote_input` is a fallback path: mouse and keyboard events are relayed over the same socket while the data channel is still negotiating.

A host disconnecting closes the session and notifies the viewer.

## Running it

```bash
npm install
npm start
```

`http://localhost:3000` — open it in two browsers, register on one and join on the other with the code and PIN it shows.

The `public/` folder is the whole client: `index.html`, `client.js`, `style.css`. It has no build step and no framework.

## Deploying

`render.yaml` describes a single Node web service. Any host that runs `node server.js` works; Socket.IO needs WebSocket upgrades to reach the process, so a platform that only proxies HTTP requests will not carry the session.

## Notes

- Session ids are upper-cased on both sides so a code read aloud still matches.
- `maxHttpBufferSize` is 10 MB, enough for SDP blobs and file chunks over the data channel.
- CORS is open and there is no rate limit; the PIN is the only access control. Treat this as a demo relay, not a hardened service.

## Stack

Node.js · Express · Socket.IO · WebRTC

## Author

[Muhammer Taşçı](https://muhammertasci11.github.io/) — software developer, mechatronics engineering student.

## License

MIT - see [LICENSE](LICENSE).
