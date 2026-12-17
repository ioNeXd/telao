# AGENTS.md — Telão Project Guide

This document describes the architecture, invariants, testing setup, and critical rules of **Telão** so any developer or AI coding agent can work on the repository immediately without losing context.

---

## 1. Overview

- **Project:** Telão — single-file, zero-bundler PWA for live P2P browser screen sharing (Chrome/Edge) built on WebRTC + PeerJS.
- **Production URL (GitHub Pages):** `https://ionexd.github.io/telao/`
- **Current UI Version:** `v2.5`
- **Service Worker Cache (`sw.js`):** `telao-v8`
- **UI Languages:** Bilingual **Portuguese (Brazil)** (`pt-BR`, default) and **English (United States)** (`en-US`), toggled via the Brazil/US flag switcher in the lobby and room topbar.

---

## 2. File Structure

| File / Directory | Purpose |
| --- | --- |
| `index.html` | Complete single-file application (CSS + HTML + `<script id="telao-perf-lib">` pure logic module + runtime JS). |
| `config.js` | Optional runtime overrides (`window.TELAO_TURN`, `window.TELAO_PEER_OPTS`). Keep empty in public repos (never commit paid secrets). |
| `sw.js` | PWA Service Worker for offline cache and instant loads. Controlled by `const VERSAO = 'telao-v8'`. |
| `peerjs.min.js` | Local bundled copy of `peerjs@1.5.5` so the app never breaks if external CDNs fail. |
| `manifest.webmanifest`, `icon.svg`, `icon-192.png`, `icon-512.png` | PWA manifest and app icons. |
| `server.js` | Minimal Express 5 static server (`npm run dev` / `npm start` on port 3000) serving only whitelisted public assets. |
| `package.json` | Dev/start/lint/test scripts and `express` + `playwright` dependencies. |
| `tests/perf.test.js`, `tests/server.test.js` | Fast `node:test` unit tests for `window.TelaoPerf` pure logic and static server security. |
| `tests/*.js` (`run-all.js`, `mock-peer.js`, `salas.js`, `qualidade.js`, `recursos.js`, `retransmissao.js`, `site.js`, `novidades.js`) | Playwright E2E test suite running against Chromium with simulated PeerJS signaling. |
| `.github/workflows/pages.yml` | Automated GitHub Pages build and deploy on `main`. |
| `.github/workflows/tests.yml` | Runs `npm test` on every `push` and `pull_request`. |
| `README.md`, `ARCHITECTURE.md`, `CONTRIBUTING.md`, `LICENSE` | Project documentation and MIT License (all in English). |

---

## 3. Critical Rules (Do Not Break)

1. **Always bump the Service Worker cache in `sw.js`:**
   - Whenever `index.html`, `config.js`, or static assets change, increment `const VERSAO = 'telao-vX'` in `sw.js` so browsers invalidate stale caches and trigger the in-app update banner.
2. **Keep visible version badges synchronized:**
   - The UI version badge appears in two places in `index.html`:
     - Lobby: `<span class="ver-pill" id="appVersion">v2.5</span>`
     - Room topbar: `<span class="ver-mini">v2.5</span>`
   - Update both together on every release.
3. **Custom capture source selector (`.csel` / `#surfaceSel`):**
   - The custom dropdown (`.csel-btn` + `.csel-menu`) wraps `<select id="surfaceSel" class="csel-native">`.
   - **NEVER** hide `#surfaceSel` with `display: none` or `hidden` — keep `position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; pointer-events: none;`.
   - Reason: Playwright E2E tests (`tests/recursos.js`, `tests/novidades.js`) invoke `page.selectOption('#surfaceSel', 'monitor')` and `page.selectOption('#surfaceSel', 'obs')`, which require a non-zero bounding box.
   - Any change on `#surfaceSel` calls `applySurfaceUi()` → `syncSurfaceCustom()` to keep the custom menu and native `<select>` 100% in sync.
4. **Preserve Playwright-tested IDs and default PT-BR copy:**
   - Default language MUST remain `pt` (`pt-BR`) on initial load when `localStorage['telao:lang']` is unset so existing Playwright assertions (`tests/*.js`) continue to pass.
   - Do not rename these IDs without updating `tests/`:
     - `#lobby`, `#lobbyForm`, `#nameInput`, `#passInput`, `#createBtn`, `#joinBtn`, `#codeInput`, `#fixedBox`, `#fixedName`, `#fixedBtn`, `#testBtn`, `#testOut`, `#lobbyMsg`
     - `#room`, `#roomCode`, `#copyBtn`, `#qrBtn`, `#qrDlg`, `#qrCanvas`, `#qrText`, `#qrClose`, `#roster`, `#stage`, `#spot`, `#grid`, `#chat`, `#chatBtn`, `#chatInput`, `#chatForm`, `#settings`, `#setBtn`
     - `#surfaceSel`, `#surfWrap`, `#obsBox`, `#obsVideo`, `#obsAudio`, `#obsRefresh`, `#audioChk`, `#fanSel`, `#relayChk`, `#gameChk`, `#autoqChk`, `#lockChk`, `#soloChk`, `#shareBtn`, `#pauseBtn`, `#swapBtn`, `#cinemaBtn`
5. **Keep the zero-bundler static architecture:**
   - `index.html` must run directly as a static file on GitHub Pages without any JS bundling or transpilation step.
   - Keep pure calculations inside `<script id="telao-perf-lib">` so `tests/perf.test.js` can load and unit-test them via Node `vm`.
6. **GitHub Actions workflow versions:**
   - Keep `.github/workflows/pages.yml` on `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5`, and `actions/deploy-pages@v5` (never downgrade `upload-pages-artifact` to `@v3`).

---

## 4. Verification Checklist Before Merging

1. Run unit tests: `node --test tests/perf.test.js tests/server.test.js`
2. Run syntax lint: `npm run lint`
3. Run Playwright E2E suite: `npm test`
4. Verify `sw.js` `VERSAO` was incremented if `index.html` or assets changed.
5. Verify both **PT-BR** and **EN-US** views render cleanly without overlapping or clipped controls.
