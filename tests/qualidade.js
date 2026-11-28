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
  const A=await open('A'); await A.fill('#nameInput','Ana'); await A.click('#createBtn'); await A.waitForSelector('#room:not([hidden])');
  const code=(await A.textContent('#roomCode')).trim();
  const B=await open('B'); await B.fill('#nameInput','Bia'); await B.fill('#codeInput',code); await B.click('#joinBtn'); await B.waitForSelector('#room:not([hidden])',{timeout:15000}); await sleep(500);
  const aId = await A.evaluate(()=>window.__telao.me), bId = await B.evaluate(()=>window.__telao.me);
  // Bia pede qualidade baixa pra tela da Ana (caminho da mensagem: B -> dono -> A)
  await B.evaluate(id=>window.__telaoFns.sendMsg({t:'qreq',target:id,level:'low'}), aId); await sleep(500);
  ok(await A.evaluate(id=>window.__telao.viewerQ.get(id), bId)==='low', 'Ana registrou o pedido "Baixa" da Bia');
  await B.evaluate(id=>window.__telaoFns.sendMsg({t:'qreq',target:id,level:'med'}), aId); await sleep(400);
  ok(await A.evaluate(id=>window.__telao.viewerQ.get(id), bId)==='med', 'pedido mudou pra "Média"');
  await B.evaluate(id=>window.__telaoFns.sendMsg({t:'qreq',target:id,level:'auto'}), aId); await sleep(400);
  ok(await A.evaluate(id=>window.__telao.viewerQ.has(id), bId)===false, 'voltou pra Auto (pedido removido)');
  await B.evaluate(id=>window.__telaoFns.sendMsg({t:'qreq',target:id,level:'<script>'}), aId); await sleep(300);
  ok(await A.evaluate(id=>window.__telao.viewerQ.has(id), bId)===false, 'nível inválido ignorado');
  // applyEncoding: cálculo do teto por espectador, com RTCRtpSender falso
  const enc = await A.evaluate(async id=>{
    const S=window.__telao; S.viewerQ.set(id,'low'); S.quality='full'; S.settings.game=false;
    S.local={getVideoTracks:()=>[{getSettings:()=>({height:1080})}]};
    let got=null; const sender={track:{kind:'video'},getParameters:()=>({encodings:[{}]}),setParameters:async p=>{got=got||JSON.parse(JSON.stringify(p));}};
    window.__telaoFns.applyEncoding({peer:id,peerConnection:{getSenders:()=>[sender]}}); await new Promise(r=>setTimeout(r,50)); S.local=null; return got.encodings[0]; }, bId);
  ok(enc.maxBitrate===1500000 && enc.maxFramerate===30 && enc.scaleResolutionDownBy===2.25, 'teto "Baixa" em 1080p: '+JSON.stringify(enc));
  // botão de qualidade existe e alterna rótulo
  const lbl = await B.evaluate(id=>{ const S=window.__telao; const F=window.__telaoFns; const t=F.ensureTile(id); S.myQ.clear(); t.name='Ana'; F.cycleViewQuality(t); const a=t.el.querySelector('[data-act="qual"]').textContent; F.cycleViewQuality(t); const b=t.el.querySelector('[data-act="qual"]').textContent; F.cycleViewQuality(t); const c=t.el.querySelector('[data-act="qual"]').textContent; return [a,b,c]; }, aId);
  ok(lbl.join()==='Média,Baixa,Auto', 'botão alterna Média → Baixa → Auto: '+lbl.join(' → '));
  console.log('erros de página:', errs.length?errs:'nenhum'); console.log(fails?'FALHAS: '+fails:'TUDO OK');
  process.exitCode = fails ? 1 : 0;
  await browser.close();
})().catch(e=>{console.error('ERRO',e);process.exit(1);});
