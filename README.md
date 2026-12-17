# Telão

Live peer-to-peer screen sharing for friends right in the browser (Chrome or Edge on desktop) — zero install, zero video server, zero bundler, and installable as a Progressive Web App (PWA).

Built for gaming groups who talk on Discord and want crisp, low-latency, high-FPS screen sharing with full control over quality, frame rate, audio isolation, and GPU encoding.

---

## Key Features

- **Direct P2P WebRTC Streaming + 1-Level Friend Relay**: Video goes directly between browsers via WebRTC + PeerJS. When more than 2 friends watch, extra viewers can relay through a high-capacity friend (scored by available upload bitrate, RTT, and direct path) to protect your GPU and NVENC session budget.
- **Independent Quality, Fluency (FPS), and Content Mode Controls**:
  - **Quality**: `Light` (`720p30`, 2.5 Mbps), `Full HD` (`1080p60`, 8 Mbps), `2K` (`1440p60`, 16 Mbps), and `4K` (`2160p60`, 30 Mbps) — enforced via both `track.applyConstraints()` and `RTCRtpSender` `scaleResolutionDownBy` / `maxBitrate`.
  - **Fluency (FPS)**: `Auto` (from tier), `30 fps`, or `60 fps` decoupled from resolution.
  - **Content Mode**:
    - **Game** (`motion` + `maintain-framerate`) for smooth 60 fps action.
    - **Stable** (`maintain-framerate-and-resolution`, Chrome 144+) with live `getParameters()` read-back verification.
    - **Text** (`detail` + `maintain-resolution`) for crisp code, text, and fine UI lines (4:4:4/4:2:2 capable on D3D12).
- **Flexible Capture & Discord-Safe Audio Isolation**:
  - **App Window**: Requests Chrome 141+ `windowAudio: 'window'` and `restrictOwnAudio: true` anti-echo filtering.
  - **Entire Screen**: Captures full monitor + system audio (`displaySurface: 'monitor'`, `systemAudio: 'include'`, `restrictOwnAudio: true`).
  - **OBS Virtual Camera**: Captures OBS video + virtual audio cable (e.g., VB-Cable) for 100% isolated game audio without Discord voices.
  - Quick preset filter chips inside the source selector dropdown to filter capture sources in one click.
- **Smart Codec & Encoder Telemetry**:
  - Per-viewer **HEVC (H.265)** negotiation when both sender and viewer report hardware acceleration, with automatic **H.264** fallback and software **AV1** protection.
  - Live **Encoder Traffic Light** (`powerEfficientEncoder`, `encoderImplementation`, Chrome 158+/159 `D3D12VideoEncodeAccelerator`, ms/frame vs frame budget).
  - **Dynacast** (pauses encoding for viewers whose tab is hidden or tile is minimized) and **Adaptive Stream** (scales resolution to viewer tile size with hysteresis).
  - **NVIDIA GeForce 8-session NVENC Warning** when "All direct" is enabled with 4+ viewers.
- **Built-in Diagnostics & Utilities**:
  - **3-second Quick Encoder Test** (local WebRTC loopback, no server required).
  - **P2P Speed Test with a Friend** (3 MB DataChannel throughput + RTT test with 1-click recommended quality).
  - **60-second Benchmark Mode** and automatic **End-of-Session Summary** modal.
  - **Per-Game Profiles** (auto-detected from `track.label`), **Audio Presets** (Music / Voice / Economy + optional `audio/red`), **0–200% Volume Boost**, **Cinema Mode**, **Document Picture-in-Picture**, **Stats for Nerds**, **Recording Timer**, **Moderator Roles & Polls**, and **Fixed Rooms** (`#s-room-name`) with optional room passwords.
- **Bilingual UI (PT-BR / EN-US)**: Instant Brazil / United States flag switcher in the lobby and room topbar.

---

## Quick Start (Local Development)

Requires **Node.js 20+**.

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in Chrome or Edge.

### Running Tests

```bash
# Fast unit tests (pure performance logic + static server security)
node --test tests/perf.test.js tests/server.test.js

# Full Playwright E2E suite (runs Chromium with simulated PeerJS signaling)
npx playwright install chromium
npm test
```

---

## Deploy to GitHub Pages

Telão runs as a static zero-bundler site — no build pipeline needed.

1. Fork or push this repository to GitHub (public repository).
2. Go to **Settings > Pages > Build and deployment** and set **Source** to **GitHub Actions**.
3. Wait for the **Publicar no GitHub Pages** workflow in the **Actions** tab to complete.
4. Open your published HTTPS URL, create a room, and invite friends with **Copy link** or **QR**.

---

## Optional TURN & PeerJS Configuration (`config.js`)

If friends behind strict NAT / CGNAT cannot connect directly, configure a free TURN relay (such as **Cloudflare Realtime TURN**, **Metered**, or **ExpressTURN**) in `config.js`:

```js
window.TELAO_TURN = [
  {
    urls: ['turn:turn.example.com:3478?transport=udp', 'turns:turn.example.com:5349?transport=tcp'],
    username: 'YOUR_USERNAME',
    credential: 'YOUR_CREDENTIAL',
  },
];
```

> **Security Note:** Never commit paid or static production TURN credentials to a public repository.

---

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — System topology, WebRTC encoding pipeline, pure performance engine, and PWA design.
- [AGENTS.md](AGENTS.md) — Engineering conventions, test-sensitive selectors, and critical invariants for contributors and AI agents.
- [CONTRIBUTING.md](CONTRIBUTING.md) — Local setup, testing checklist, and pull request workflow.
- [LICENSE](LICENSE) — MIT License.
