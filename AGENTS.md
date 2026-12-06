# AGENTS.md — Guia Completo do Projeto Telão

Este arquivo documenta toda a arquitetura, decisões, regras críticas, histórico e pendências do **Telão** para que qualquer IA ou desenvolvedor possa assumir o projeto imediatamente sem perder contexto.

---

## 1. Visão Geral

- **Projeto:** Telão — app web (PWA) single-file para compartilhamento de tela P2P ao vivo entre amigos direto no navegador (Chrome/Edge), usando WebRTC + PeerJS.
- **Repositório:** `https://github.com/ioNeXd/telao.git` (público, branch padrão `main`, forks e Pull Requests habilitados).
- **Site em produção (GitHub Pages):** `https://ionexd.github.io/telao/`
- **Versão atual na interface:** `v2.0`
- **Cache atual do Service Worker (`sw.js`):** `telao-v3`
- **Idioma:** Português do Brasil (`pt-BR`) tanto na interface quanto na comunicação com o usuário.

---

## 2. Estrutura de Arquivos

| Arquivo / Pasta | Função |
| --- | --- |
| `index.html` | Aplicação completa (CSS + HTML + JS em arquivo único). Contém lobby, sala, chat, reações, modo jogo, modo cinema, OBS virtual camera, diagnóstico de rede e seletor customizado de tela. |
| `config.js` | Configurações opcionais expostas em `window.TELAO_TURN` (servidor TURN próprio) e `window.TELAO_PEER_OPTS` (PeerJS Server próprio). Atualmente `window.TELAO_TURN = []`. **Não colocar segredos pagos aqui** (repositório público). |
| `sw.js` | Service Worker para cache offline e carregamento rápido. Controlado por `const VERSAO = 'telao-v3'`. |
| `peerjs.min.js` | Cópia local do `peerjs@1.5.5` commitada na raiz para evitar 404 e dependência de CDNs externos (o `index.html` tenta `./peerjs.min.js` primeiro e tem fallback para CDNs). |
| `manifest.webmanifest` | Manifesto PWA (nome, tema `#0f131a`, ícones). |
| `icon.svg`, `icon-192.png`, `icon-512.png` | Ícones do app e PWA. |
| `package.json` | Dependência `playwright` e script `npm test` (`node tests/run-all.js`). |
| `tests/` | Suíte de testes automatizados E2E em Playwright + Chromium usando servidor/PeerJS simulado (`mock-peer.js`): `salas.js`, `qualidade.js`, `recursos.js`, `retransmissao.js`, `site.js`, `novidades.js`. |
| `.github/workflows/pages.yml` | Build e deploy automático no GitHub Pages em push na `main`. |
| `.github/workflows/tests.yml` | Roda `npm test` em todo `push` e `pull_request`. |
| `README.md` | Guia de uso voltado ao usuário final. |

---

## 3. Regras Críticas (O que NÃO quebrar)

1. **Sempre incrementar o cache em `sw.js`:**
   - Toda vez que alterar `index.html`, `config.js` ou assets estáticos, incremente `const VERSAO = 'telao-vX'` em `sw.js` (ex.: `telao-v3` → `telao-v4`) para que os navegadores descartem o cache antigo automaticamente.
2. **Manter a versão visível sincronizada:**
   - A versão exibida abaixo do título **TELÃO** existe em dois lugares no `index.html`:
     - Lobby: `<span class="ver-pill" id="appVersion">v2.0</span>`
     - Sala (topbar): `<span class="ver-mini">v2.0</span>`
   - Ao lançar uma mudança relevante de UI/funcionalidade, atualize ambos juntos.
3. **Seletor customizado de origem da tela (`.csel` / `#surfaceSel`):**
   - O menu visual customizado (`.csel-btn` + `.csel-menu`) envolve o `<select id="surfaceSel" class="csel-native">`.
   - **NUNCA** coloque `display: none` ou `hidden` no `#surfaceSel` — ele usa `position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; pointer-events: none;`.
   - Motivo: os testes Playwright (`tests/recursos.js` e `tests/novidades.js`) chamam `page.selectOption('#surfaceSel', 'monitor')` e `page.selectOption('#surfaceSel', 'obs')`, que exigem que `#surfaceSel` esteja visível no layout (bounding box > 0).
   - Toda alteração no `#surfaceSel` dispara `applySurfaceUi()` → `syncSurfaceCustom()`, mantendo o botão customizado e o `<select>` nativo 100% sincronizados.
4. **IDs usados pelos testes Playwright (não renomear sem atualizar `tests/`):**
   - `#lobby`, `#lobbyForm`, `#nameInput`, `#passInput`, `#createBtn`, `#joinBtn`, `#codeInput`, `#fixedBox`, `#fixedName`, `#fixedBtn`, `#testBtn`, `#testOut`
   - `#room`, `#roomCode`, `#copyBtn`, `#qrBtn`, `#qrDlg`, `#roster`, `#stage`, `#spot`, `#grid`, `#chat`, `#chatBtn`, `#chatInput`, `#chatForm`, `#settings`, `#setBtn`
   - `#surfaceSel`, `#surfWrap`, `#obsBox`, `#obsVideo`, `#obsAudio`, `#obsRefresh`, `#audioChk`, `#fanSel`, `#relayChk`, `#gameChk`, `#autoqChk`, `#lockChk`, `#soloChk`, `#shareBtn`, `#pauseBtn`, `#swapBtn`, `#cinemaBtn`
5. **Manter arquitetura sem bundler:**
   - O app roda estaticamente direto do `index.html`, sem etapa de transpilação/build JS. Preserve essa simplicidade.

---

## 4. CI/CD e Deploy (GitHub Pages + Testes)

- **GitHub Pages:** configurado em **Settings > Pages > Source: GitHub Actions**.
- **Versões das Actions em `.github/workflows/pages.yml`:**
  - `actions/configure-pages@v6`
  - `actions/upload-pages-artifact@v5`
  - `actions/deploy-pages@v5`
  - *(Não rebaixar `upload-pages-artifact` para `@v3`, pois a API antiga de artifacts foi desativada pelo GitHub e faz `deploy-pages` falhar com `"No artifacts named github-pages were found"`.)*
- **Testes no GitHub Actions:** `.github/workflows/tests.yml` instala Node 22 + Playwright Chromium e executa `npm test`.
- **Rodar testes localmente:**
  ```powershell
  npm install
  npx playwright install chromium
  npm test
  ```

---

## 5. Histórico do que Já Foi Feito

- `bac77ff`: Commit inicial do projeto no repositório `ioNeXd/telao`.
- `7cc1b12`: Adicionado `peerjs.min.js` local na raiz para eliminar erro 404 e dependência de CDN; bump do `sw.js` para `telao-v2`.
- `c2c2364`: Atualizadas actions do `pages.yml` (`configure-pages@v6`, `upload-pages-artifact@v5`, `deploy-pages@v5`) corrigindo falha de deploy no GitHub Pages.
- `b2b0719`: Redesign completo e responsivo em `index.html`:
  - Badge de versão (`v2.0`) abaixo de `TELÃO` no lobby e na topbar.
  - Menu customizado `.csel` para escolha da tela/origem (Janela de um app, Tela inteira, Câmera virtual do OBS) com ícones SVG, descrições e navegação por teclado.
  - Melhorias de espaçamento, contraste, `backdrop-filter`, selects escuros e breakpoints responsivos (`<= 960px`, `<= 860px`, `<= 640px`, `<= 440px`).
  - Bump do `sw.js` para `telao-v3`.
  - Validado com sucesso em `Publicar no GitHub Pages` e `Testes`.

---

## 6. Problema Conhecido / Pendência Principal (Rede / TURN)

- **Sintoma reportado:** o usuário e um amigo específico não conseguem entrar na sala um do outro (mas ambos conectam normalmente com outros amigos).
- **Causa confirmada pelo botão "Testar minha conexão":**
  - NAT simétrico / CGNAT nos dois lados.
  - Servidores TURN públicos gratuitos embutidos no `index.html` (`turn.peerjs.com` e `openrelay.metered.ca`) estão fora do ar (*"Relay (TURN) indisponível agora"*).
- **Solução definitiva pendente:**
  - Quando o usuário criar uma conta gratuita de TURN (**Metered** `dashboard.metered.ca/signup` ou **ExpressTURN** `expressturn.com`, 50 GB/mês grátis) e enviar as credenciais:
    1. Adicionar o array de objetos `{ urls, username, credential }` em `window.TELAO_TURN` dentro de `config.js`.
    2. Incrementar `VERSAO` em `sw.js`.
    3. Commitar e dar `git push origin main`.
- **Alternativas já explicadas ao usuário (sem código):**
  - Um dos dois ligar **Cloudflare WARP (1.1.1.1)** ou rede virtual (Tailscale/Radmin).
  - Pedir ao provedor para sair do CGNAT ou ativar IPv6 (ou ativar UPnP/IPv6 se não houver CGNAT).

---

## 7. Ambiente Local & Checklist Antes de Dar Push

- **SO local:** Windows com **PowerShell 5.1** (não usar `&&` para encadear comandos; usar `;` e checar `$LASTEXITCODE`).
- **Checklist rápido para qualquer alteração futura:**
  1. Editar `index.html` / `config.js` preservando os IDs testados pelo Playwright e mantendo `#surfaceSel` acessível.
  2. Atualizar `VERSAO` em `sw.js` (e a versão `vX.Y` em `#appVersion` / `.ver-mini` se for release nova).
  3. Fazer commit limpo na `main` e `git push origin main`.
  4. Conferir se os dois workflows em `https://github.com/ioNeXd/telao/actions` (**Testes** e **Publicar no GitHub Pages**) ficaram verdes (`success`).
