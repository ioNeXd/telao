# Architecture

Telão is designed around a **zero-bundler, single-file client architecture** so the entire application can be deployed directly to static hosting (such as GitHub Pages) while still providing advanced WebRTC media control, offline PWA support, and deterministic unit testability.

---

## 1. High-Level Structure

```text
index.html
├── <style>                   Design tokens, responsive layouts, animations (.csel-menu, .tile, dialogs)
├── <body>
│   ├── #lobby                Entry screen, language switcher (BR/US), fixed room panel, connection & 3s encoder tests
│   ├── #room                 Topbar (room code, roster, language switcher, controls), stage (spot + grid), chat, dock, settings drawer
│   └── <dialog> modals       QR invite, end-of-session summary
├── <script id="telao-perf-lib">
│                             Pure, side-effect-free performance/WebRTC helper library exposed as window.TelaoPerf
│                             (also directly testable in Node via tests/perf.test.js)
└── <script>                  PeerJS signaling, room state machine, capture pipeline, WebRTC sender/receiver control, i18n engine, UI rendering
```

Supporting files:
- `peerjs.min.js`: Local copy of PeerJS 1.5.5 for CDN-independent signaling.
- `config.js`: Optional `window.TELAO_TURN` and `window.TELAO_PEER_OPTS` overrides.
- `sw.js`: Network-first Service Worker with offline cache fallback and versioned cache invalidation (`SKIP_WAITING` + update banner).
- `server.js`: Minimal Express 5 static file server using an explicit `PUBLIC_FILES` allowlist for local development and hosting environments requiring port 3000.

---

## 2. Signaling & Room Topology

### Control Plane (Star Topology)
- The room creator acts as the **room host** (`S.host = true`) on a deterministic PeerJS ID derived from the room code (`telao-<CODE>` or `telao-s-<fixed-name>`).
- Every participant opens one reliable PeerJS DataChannel to the host.
- The host owns the authoritative `S.registry` (roster, moderators, chat read-only flag, mute list, room lock, solo-presenter lock, active poll, chat history) and broadcasts state updates.
- **Automatic Host Migration**: If the host disconnects, remaining peers elect the next deterministic host from the roster and reconnect automatically without kicking the room.

### Media Plane (Direct + 1-Level Friend Relay)
- To avoid overloading a single broadcaster's upload bandwidth and GPU NVENC session limit (8 concurrent sessions on NVIDIA GeForce GPUs shared with OBS/Discord):
  - Up to `S.settings.fan` viewers (default **2**, configurable in Settings) receive direct WebRTC media calls from the broadcaster.
  - Additional viewers are assigned to a **1-level friend relay** selected by `TelaoPerf.pickBestRelay()` using measured `availableOutgoingBitrate`, RTT, direct ICE path bonus, and current relay load (capped at 3 children per relay, never deeper than 1 hop).
  - If a relay disconnects, affected viewers automatically fall back to direct delivery or another healthy relay.

---

## 3. Capture & WebRTC Encoding Pipeline

### Capture Sources (`capture()`)
1. **App Window (`window`)**: Calls `getDisplayMedia` with `displaySurface: 'window'`, `windowAudio: 'window'`, `systemAudio: 'exclude'`, `restrictOwnAudio: true` (Chrome 141+ anti-echo filtering of the Telão tab's own audio, with `strictOwnAudio` detection and `TypeError` fallback), and `CaptureController.setFocusBehavior('no-focus-change')` to avoid unexpected alt-tabbing.
2. **Entire Screen (`monitor`)**: Calls `getDisplayMedia` with `displaySurface: 'monitor'`, `monitorTypeSurfaces: 'include'`, `systemAudio: 'include'`, `windowAudio: 'system'`, and `restrictOwnAudio: true`.
3. **OBS Virtual Camera (`obs`)**: Calls `getUserMedia` with the selected virtual camera device and optional virtual audio cable (`echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`, 48 kHz stereo).

### Quality, Fluency & Content Modes (`curQ()`, `changeQuality()`, `applyEncoding()`)
- **Quality Tiers**: `leve` (720p30 · 2.5 Mbps), `full` (1080p60 · 8 Mbps), `qhd` (1440p60 · 16 Mbps), `uhd` (2160p60 · 30 Mbps).
- **Decoupled Fluency**: Selecting `30 fps` or `60 fps` overrides the tier's default FPS and scales target bitrate proportionally (~65% for halving, ~150% for doubling).
- **Explicit 2K/4K Unlock**: Selecting `2K` or `4K` explicitly releases the optional Game Mode 1080p cap so all four tiers genuinely change resolution and bitrate.
- **Dual Enforcement**:
  1. `track.applyConstraints({ height: { ideal, max }, frameRate: { ideal, max } })` (with `OverconstrainedError` fallback to `ideal`-only).
  2. `RTCRtpSender.setParameters()` via `TelaoPerf.buildEncodingTarget()`, which sets `active` (Dynacast), `maxBitrate`, `maxFramerate`, `scaleResolutionDownBy = max(adaptScale, capH / min(q.height, viewerCapH))`, and `degradationPreference`.
- **Content Modes**:
  - `game`: `contentHint = 'motion'`, `degradationPreference = 'maintain-framerate'`.
  - `stable`: `contentHint = 'motion'`, `degradationPreference = 'maintain-framerate-and-resolution'` (Chrome 144+, verified via `sender.getParameters()` read-back with automatic fallback on older browsers).
  - `text`: `contentHint = 'detail'`, `degradationPreference = 'maintain-resolution'`.
- **No-Op Parameter Guard & Hysteresis**: `encodingParamsChanged()` skips redundant `setParameters()` calls (preventing WebRTC encoder resets and 6–10× keyframe spikes), while `nextAdaptScale()` requires consecutive overloaded ticks and 20s/45s cooldowns before changing resolution scale.

### Codec & Audio SDP Negotiation
- `probeCodecCaps()` inspects `RTCRtpSender.getCapabilities`, `RTCRtpReceiver.getCapabilities`, and `navigator.mediaCapabilities.encodingInfo/decodingInfo({ type: 'webrtc' })`.
- `chooseCodecOrder()` negotiates **HEVC (H.265)** only when enabled and hardware-accelerated on both sender and viewer, falls back to **H.264**, and demotes **AV1** if the sender lacks hardware AV1 encoding.
- `tuneAudioSdpStr()` configures Opus `fmtp` for `music` (128 kbps stereo), `voice` (64 kbps mono), or `eco` (32 kbps mono) with in-band FEC and optional `audio/red` payload prioritization.

---

## 4. Telemetry, Diagnostics & Internationalization

- **Encoder Traffic Light**: Compares measured encode time per frame (`delta totalEncodeTime / delta framesEncoded`) against the frame budget (`1000 / targetFps`), exposing hardware vs software status and D3D12 detection (`D3D12VideoEncodeAccelerator`).
- **Session Recorder**: Continuously samples per-peer FPS, bitrate, packet loss %, RTT, jitter buffer delay, encoder implementation, and `degradationPreference`, formatting a copyable report on `stopShare()` / `leave()`.
- **Internationalization (i18n)**: Lightweight built-in dictionary (`pt` / `en`) persisted in `localStorage['telao:lang']`, updating `<html lang>`, static DOM nodes, dynamic dock segments, `.csel-menu` source labels/filter chips, and status messages without page reload.
