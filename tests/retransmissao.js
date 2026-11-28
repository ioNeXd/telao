const path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const fs = require('fs');
const html = fs.readFileSync(path.join(ROOT, 'index.html'),'utf8');
const mock = fs.readFileSync(path.join(__dirname, 'mock-peer.js'),'utf8');
const sleep = ms => new Promise(r=>setTimeout(r,ms));
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) fails++;};
(async()=>{
  const browser = await chromium.launch({args:['--no-sandbox','--disable-features=WebRtcHideLocalIpsWithMdns','--autoplay-policy=no-user-gesture-required']});
  const ctx = await browser.newContext({viewport:{width:1280,height:800}});
  const peers = new Map();
  await ctx.exposeBinding('__reg', async ({page},id)=>{ if(peers.has(id)) return false; peers.set(id,page); return true; });
  await ctx.exposeBinding('__unreg', async ({page},id)=>{ if(peers.get(id)===page) peers.delete(id); });
  await ctx.exposeBinding('__send', async ({page},to,pl)=>{ const t=peers.get(to); if(!t) return false; t.evaluate(p=>window.__deliver(p),pl).catch(()=>{}); return true; });
  await ctx.route('**/*', r=>{ const u=r.request().url(); if(u==='http://localhost:8765/') return r.fulfill({contentType:'text/html',body:html}); if(u.includes('peerjs')) return r.fulfill({contentType:'application/javascript',body:mock}); return r.abort(); });
  const errs=[];
  const open=async n=>{ const p=await ctx.newPage(); p.on('pageerror',e=>errs.push(n+': '+e.message));
    await p.addInitScript(()=>{ window.TELAO_DEBUG=true;
      navigator.mediaDevices.getDisplayMedia = async () => {
        const c=document.createElement('canvas'); c.width=640; c.height=360; const g=c.getContext('2d'); let i=0;
        setInterval(()=>{ g.fillStyle='hsl('+(i*7%360)+',70%,50%)'; g.fillRect(0,0,640,360); g.fillStyle='#fff'; g.font='40px sans-serif'; g.fillText('frame '+(i++),40,180); },33);
        const st=c.captureStream(30); try{ const ac=new AudioContext(); const o=ac.createOscillator(); const d=ac.createMediaStreamDestination(); o.connect(d); o.start(); d.stream.getAudioTracks().forEach(t=>st.addTrack(t)); }catch{}
        return st; };
    }); await p.goto('http://localhost:8765/'); return p; };
  const A=await open('A'); await A.fill('#nameInput','Ana'); await A.click('#createBtn'); await A.waitForSelector('#room:not([hidden])');
  const code=(await A.textContent('#roomCode')).trim();
  const others=[]; 
  for (const n of ['Bia','Caio','Duda','Eva']) { const p=await open(n); await p.fill('#nameInput',n); await p.fill('#codeInput',code); await p.click('#joinBtn'); await p.waitForSelector('#room:not([hidden])',{timeout:15000}); others.push(p); await sleep(300); }
  await sleep(800);
  // A transmite com fan=2 (padrão)
  await A.evaluate(()=>window.__telaoFns.startShare());
  const playing = p => p.evaluate(()=>{ const t=[...window.__telao.tiles.values()].find(x=>x.id!=='me'); return !!t && t.video.videoWidth>0 && t.video.readyState>=2; });
  async function waitAll(pages, ms){ const t0=Date.now(); while(Date.now()-t0<ms){ const r=await Promise.all(pages.map(playing)); if(r.every(Boolean)) return r; await sleep(500);} return Promise.all(pages.map(playing)); }
  let r = await waitAll(others, 25000);
  ok(r.every(Boolean), 'os 4 amigos estão recebendo vídeo: '+r.join(','));
  const st = await A.evaluate(()=>({direct:[...window.__telao.out.keys()].length, relayed:[...window.__telao.relayed].map(([v,x])=>[v,x.relay,x.ok])}));
  ok(st.direct===2, 'Ana tem só '+st.direct+' envios diretos (esperado 2)');
  ok(st.relayed.length===2 && st.relayed.every(x=>x[2]), 'dois amigos recebem por retransmissão confirmada: '+JSON.stringify(st.relayed.map(x=>[x[0].slice(0,4),x[1].slice(0,4),x[2]])));
  const fwdCounts = await Promise.all(others.map(p=>p.evaluate(()=>window.__telao.fwd.size)));
  ok(fwdCounts.reduce((a,b)=>a+b,0)===2, 'retransmissores ativos: '+fwdCounts.join(','));
  // texto "Assistindo" no dock da Ana
  await sleep(1500);
  const watch = await A.textContent('#watchers');
  ok(/via/.test(watch), 'dock mostra quem recebe via amigo: '+watch.trim().slice(0,90));
  // qualidade baixa pedida por um amigo retransmitido deve chegar no retransmissor
  const relayedViewerIdx = await Promise.all(others.map(async (p,i)=>({i, id: await p.evaluate(()=>window.__telao.me), via: await p.evaluate(()=>{ const c=window.__telao.inc.get([...window.__telao.roster].find(([id,m])=>m.sharing)[0]); return c&&c.metadata&&c.metadata.via||''; })})));
  const rv = relayedViewerIdx.find(x=>x.via);
  const aId = await A.evaluate(()=>window.__telao.me);
  await others[rv.i].evaluate(id=>window.__telaoFns.sendMsg({t:'qreq',target:id,level:'low'}), aId); await sleep(1200);
  const relayPage = others[relayedViewerIdx.findIndex(x=>x.id===rv.via)];
  const fq = await relayPage.evaluate(()=>[...window.__telao.fwdQ.values()]);
  ok(fq.join()==='low', 'pedido "Baixa" chegou ao retransmissor: '+fq.join());
  // o retransmissor sai -> quem dependia dele continua recebendo
  await relayPage.evaluate(()=>document.querySelector('#leaveBtn').click());
  const remaining = others.filter(p=>p!==relayPage);
  await sleep(2000);
  r = await waitAll(remaining, 30000);
  ok(r.every(Boolean), 'após o retransmissor sair, os 3 restantes seguem recebendo: '+r.join(','));
  const st2 = await A.evaluate(()=>({direct:[...window.__telao.out.keys()].length, relayed:window.__telao.relayed.size}));
  console.log('estado final da Ana:', JSON.stringify(st2));
  console.log('erros de página:', errs.length?errs.slice(0,5):'nenhum'); console.log(fails?'FALHAS: '+fails:'TUDO OK');
  process.exitCode = fails ? 1 : 0;
  await browser.close();
})().catch(e=>{console.error('ERRO',e);process.exit(1);});
