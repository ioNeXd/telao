const path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const fs = require('fs');
const html = fs.readFileSync(path.join(ROOT, 'index.html'),'utf8');
const mock = fs.readFileSync(path.join(__dirname, 'mock-peer.js'),'utf8');
const sleep = ms => new Promise(r=>setTimeout(r,ms));
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) fails++;};
(async()=>{
  const browser = await chromium.launch({args:['--no-sandbox']});
  const ctx = await browser.newContext();
  const peers = new Map();
  await ctx.exposeBinding('__reg', async ({page},id)=>{ if(peers.has(id)) return false; peers.set(id,page); return true; });
  await ctx.exposeBinding('__unreg', async ({page},id)=>{ if(peers.get(id)===page) peers.delete(id); });
  await ctx.exposeBinding('__send', async ({page},to,pl)=>{ const t=peers.get(to); if(!t) return false; t.evaluate(p=>window.__deliver(p),pl).catch(()=>{}); return true; });
  await ctx.route('**/*', r=>{ const u=r.request().url(); if(u==='http://localhost:8765/') return r.fulfill({contentType:'text/html',body:html}); if(u.includes('peerjs')) return r.fulfill({contentType:'application/javascript',body:mock}); return r.abort(); });
  const errs=[]; const open=async n=>{ const p=await ctx.newPage(); p.on('pageerror',e=>errs.push(n+': '+e.message)); await p.addInitScript(()=>{window.TELAO_DEBUG=true;}); await p.goto('http://localhost:8765/'); return p; };
  const A=await open('A');
  // teste de conexão (sem internet no sandbox: só confere que roda e mostra resultado)
  await A.click('#testBtn'); await A.waitForFunction(()=>!document.querySelector('#testBtn').disabled,null,{timeout:40000});
  const rows=await A.locator('#testOut .row').allTextContents();
  ok(rows.length>=3, 'teste de conexão terminou com '+rows.length+' linhas: '+rows.map(r=>r.slice(0,48)).join(' | '));
  await A.fill('#nameInput','Ana'); await A.click('#createBtn'); await A.waitForSelector('#room:not([hidden])');
  const code=(await A.textContent('#roomCode')).trim();
  // QR
  await A.click('#qrBtn'); await sleep(200);
  ok(await A.locator('#qrDlg').evaluate(d=>d.open), 'diálogo do QR abriu');
  const png = await A.locator('#qrCanvas').screenshot();
  ok((await A.textContent('#qrText')).includes('#'), 'QR mostra o link: '+(await A.textContent('#qrText')));
  await A.click('#qrClose');
  // cinema
  await A.click('#cinemaBtn');
  ok(await A.evaluate(()=>document.body.classList.contains('cinema')) && !(await A.locator('.topbar').isVisible()), 'modo cinema esconde barras');
  await A.keyboard.press('t');
  ok(!(await A.evaluate(()=>document.body.classList.contains('cinema'))), 'tecla T sai do cinema');
  // janela/tela
  await A.selectOption('#surfaceSel','monitor');
  ok((await A.evaluate(()=>window.__telao.surface))==='monitor', 'seletor de tela inteira vale');
  await A.reload(); // volta sozinho pra sala; surface persiste
  await A.waitForSelector('#room:not([hidden])',{timeout:25000}).catch(()=>{});
  ok((await A.evaluate(()=>document.querySelector('#surfaceSel').value))==='monitor', 'escolha persiste após recarregar');
  // relatório
  const rep = await A.evaluate(()=>buildReportProbe && 0).catch(()=>null);
  console.log('erros de página:', errs.length?errs:'nenhum'); console.log(fails?'FALHAS: '+fails:'TUDO OK');
  process.exitCode = fails ? 1 : 0;
  await browser.close();
})().catch(e=>{console.error('ERRO',e);process.exit(1);});
