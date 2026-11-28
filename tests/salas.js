const path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const fs = require('fs');
const html = fs.readFileSync(path.join(ROOT, 'index.html'),'utf8');
const mock = fs.readFileSync(path.join(__dirname, 'mock-peer.js'),'utf8');
const sleep = ms => new Promise(r=>setTimeout(r,ms));
let fails = 0;
const ok = (c, msg) => { console.log((c?'PASS ':'FAIL ')+msg); if(!c) fails++; };
(async () => {
  const browser = await chromium.launch({ args:['--no-sandbox'] });
  const ctx = await browser.newContext({ permissions: [] });
  const peers = new Map();
  await ctx.exposeBinding('__reg', async ({page}, id) => { if (peers.has(id)) return false; peers.set(id, page); return true; });
  await ctx.exposeBinding('__unreg', async ({page}, id) => { if (peers.get(id)===page) peers.delete(id); });
  await ctx.exposeBinding('__send', async ({page}, to, payload) => { const t = peers.get(to); if(!t) return false; t.evaluate(p=>window.__deliver(p), payload).catch(()=>{}); return true; });
  await ctx.route('**/*', route => {
    const u = route.request().url();
    if (u === 'http://localhost:8765/') return route.fulfill({ contentType:'text/html', body: html });
    if (u.includes('peerjs')) return route.fulfill({ contentType:'application/javascript', body: mock });
    return route.abort();
  });
  const errors = [];
  async function open(name, hash='') {
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(name+': '+e.message));
    await p.addInitScript(() => { window.TELAO_DEBUG = true; });
    await p.goto('http://localhost:8765/'+hash);
    return p;
  }
  const inRoom = p => p.locator('#room').isVisible();
  const names = p => p.locator('#roster .chip .nm').allTextContents();
  async function join(p, name, code) {
    await p.fill('#nameInput', name); await p.fill('#codeInput', code); await p.click('#joinBtn');
  }
  // 1. A cria
  const A = await open('A');
  await A.fill('#nameInput','Ana'); await A.click('#createBtn');
  await A.waitForSelector('#room:not([hidden])');
  const code = (await A.textContent('#roomCode')).trim();
  ok(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(code), 'sala criada: '+code);
  // 2. chat
  await A.click('#chatBtn'); await A.fill('#chatInput','oi pessoal'); await A.press('#chatInput','Enter');
  // 3. B entra, recebe histórico
  const B = await open('B'); await join(B,'Bia',code);
  await B.waitForSelector('#room:not([hidden])', {timeout:15000});
  await sleep(500);
  ok((await names(B)).length===2, 'B vê 2 na sala: '+(await names(B)).join(','));
  await B.click('#chatBtn');
  ok((await B.locator('#chatList').textContent()).includes('oi pessoal'), 'B recebeu o histórico do chat');
  // 4. C entra
  const C = await open('C'); await join(C,'Caio',code);
  await C.waitForSelector('#room:not([hidden])', {timeout:15000}); await sleep(500);
  ok((await names(A)).length===3, 'A vê 3: '+(await names(A)).join(','));
  // 5. trava e D tenta
  await A.click('#setBtn'); await A.check('#lockChk');
  const D = await open('D'); await join(D,'Duda',code);
  await D.waitForFunction(() => /travada/.test(document.querySelector('#lobbyMsg').textContent) || !document.querySelector('#room').hidden, null, {timeout:15000}).catch(()=>{});
  await sleep(500);
  const dmsg = await D.textContent('#lobbyMsg');
  ok(!(await inRoom(D)) && /travada/.test(dmsg), 'D barrado com sala travada: "'+dmsg.trim().slice(0,60)+'"');
  await A.uncheck('#lockChk');
  // 6. kick C
  A.on('dialog', d => d.accept());
  await A.locator('#roster .chip', { hasText: 'Caio' }).locator('.kick').click();
  await C.waitForFunction(() => !document.querySelector('#lobby').hidden, null, {timeout:8000}).catch(()=>{});
  const cmsg = await C.textContent('#lobbyMsg');
  ok(!(await inRoom(C)) && /removeu/.test(cmsg), 'C removido: "'+cmsg.trim().slice(0,50)+'"');
  await sleep(500);
  ok((await names(A)).length===2, 'A vê 2 depois do kick: '+(await names(A)).join(','));
  // D entra agora destravada
  await join(D,'Duda',code);
  await D.waitForSelector('#room:not([hidden])', {timeout:15000}); await sleep(500);
  ok((await names(A)).length===3, 'D entrou após destravar: '+(await names(A)).join(','));
  // 7. A sai -> B (mais antiga depois de A) assume
  await A.click('#leaveBtn');
  await sleep(14000);
  const hostB = await B.evaluate(() => window.__telao.host);
  ok(hostB===true, 'B virou dono');
  ok((await names(B)).sort().join()==='Bia,Duda', 'B/D continuam na sala: '+(await names(B)).join(','));
  ok((await names(D)).sort().join()==='Bia,Duda', 'D vê o mesmo: '+(await names(D)).join(','));
  ok((await inRoom(D)) && (await inRoom(B)), 'ninguém foi expulso');
  // chat funciona depois da migração
  await D.click('#chatBtn'); await D.fill('#chatInput','depois da migração'); await D.press('#chatInput','Enter'); await sleep(600);
  ok((await B.locator('#chatList').textContent()).includes('depois da migração'), 'chat chega no novo dono');
  // entrar na sala com o mesmo código no novo dono
  const E = await open('E'); await join(E,'Eva',code);
  await E.waitForSelector('#room:not([hidden])', {timeout:20000}); await sleep(500);
  ok((await names(B)).length===3, 'E entrou na sala migrada: '+(await names(B)).join(','));
  // 8. reload de D volta sozinho
  await D.reload(); 
  await D.waitForSelector('#room:not([hidden])', {timeout:25000}).catch(()=>{});
  ok(await inRoom(D), 'D voltou sozinho após recarregar');
  console.log('page errors:', errors.length ? errors : 'nenhum');
  console.log(fails ? 'FALHAS: '+fails : 'TUDO OK');
  process.exitCode = fails ? 1 : 0;
  await browser.close();
})().catch(e => { console.error('ERRO NO TESTE', e); process.exit(1); });
