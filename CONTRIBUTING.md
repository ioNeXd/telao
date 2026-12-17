# Contributing to Telão

Thank you for your interest in contributing to **Telão**! This guide explains how to set up the project locally, follow the codebase conventions, and verify your changes before opening a pull request.

---

## 1. Local Setup

### Prerequisites
- **Node.js 20+** (Node 22 recommended, matching CI)
- **Chrome or Edge** for manual WebRTC testing

### Install & Run
```bash
git clone https://github.com/ioNeXd/telao.git
cd telao
npm install
npm run dev
```

The local development server starts at `http://localhost:3000`.

---

## 2. Running Tests & Linting

Before opening a pull request, run all checks:

```bash
# 1. Syntax check on server, config, and service worker
npm run lint

# 2. Fast unit tests (pure WebRTC/perf logic + server allowlist)
node --test tests/perf.test.js tests/server.test.js

# 3. End-to-end Playwright suite (installs Chromium once if needed)
npx playwright install chromium
npm test
```

---

## 3. Coding Conventions

- **Zero-bundler single-file app**: Keep frontend HTML, CSS, and JavaScript inside `index.html` with no build step required for static deployment.
- **Pure logic belongs in `<script id="telao-perf-lib">`**: Put calculations, scoring, SDP transforms, and formatting rules in `window.TelaoPerf` and add corresponding unit tests in `tests/perf.test.js`.
- **Bump the Service Worker cache**: Whenever you modify `index.html`, `config.js`, or any cached static asset, increment `const VERSAO = 'telao-vX'` in `sw.js`.
- **Keep `#surfaceSel` accessible**: Do not apply `display: none` or `hidden` to `#surfaceSel`; it must remain in the layout (`opacity: 0; pointer-events: none`) so Playwright E2E tests and assistive tools work seamlessly.
- **Support both languages (PT-BR & EN-US)**: Whenever adding new UI copy, provide translations in both Portuguese and English so the Brazil/US flag switcher stays complete.
- **Never commit secrets**: Keep `config.js` free of private TURN credentials or API keys.

---

## 4. Pull Request Guidelines

1. Create a focused branch from `main` (e.g., `feat/hevc-telemetry` or `fix/quality-scaling`).
2. Keep commits clear and atomic.
3. Verify `npm run lint`, `node --test tests/perf.test.js tests/server.test.js`, and `npm test` all pass.
4. Describe what changed, how you tested it, and include screenshots for UI changes.

---

## License

By contributing to Telão, you agree that your contributions will be licensed under the [MIT License](LICENSE).
