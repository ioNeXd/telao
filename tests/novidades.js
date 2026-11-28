const path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const fs = require('fs');
const html = fs.readFileSync(path.join(ROOT, 'index.html'),'utf8');
const mock = fs.readFileSync(path.join(__dirname, 'mock-peer.js'),'utf8');
const sleep = ms => new Promise(r=>setTimeout(r,ms));
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) fails++;};
async function setup(args=[]) {
  const browser = await chromium.launch({args:['--no-sandbox','--disable-features=WebRtcHideLocalIpsWithMdns',...args]});
  const ctx = await browser.newContext({viewport:{width:1280,height:800}});
  const peers = new Map();
  await ctx.exposeBinding('__reg', async ({page},id)=>{ if(peers.has(id)) return false; peers.set(id,page); return true; });
  await ctx.exposeBinding('__unreg', async ({page},id)=>{ if(peers.get(id)===page) peers.delete(id); });
  await ctx.exposeBinding('__send', async ({page},to,pl)=>{ const t=peers.get(to); if(!t) return false; t.evaluate(p=>window.__deliver(p),pl).catch(()=>{}); return true; });
  await ctx.route('**/*', r=>{ const u=r.request().url(); if(u==='http://localhost:8765/') return r.fulfill({contentType:'text/html',body:html}); if(u.includes('peerjs')) return r.fulfill({contentType:'application/javascript',body:mock}); return r.abort(); });
  const errs=[];
  const open = async (n, hash='', init) => { const p=await ctx.newPage(); p.on('pageerror',e=>errs.push(n+': '+e.message)); await p.addInitScript(()=>{window.TELAO_DEBUG=true;}); if(init) await p.addInitScript(init); await p.goto('http://localhost:8765/'+hash); return p; };
  return { browser, ctx, errs, open };
}
(async()=>{
  const { browser, errs, open } = await setup();
  // ---- FPS separado da resolução
  const A = await open('A');
  await A.fill('#nameInput','Ana'); await A.fill('#passInput','abc'); await A.click('#fixedBox summary'); await A.fill('#fixedName','Zomboid Crew!');
  await A.click('#fixedBtn'); await A.waitForSelector('#room:not([hidden])',{timeout:20000});
  const code = await A.evaluate(()=>window.__telao.code);
  ok(code==='s-zomboid-crew', 'sala fixa criada com nome normalizado: '+code+' (placa: '+(await A.textContent('#roomCode')).trim()+')');
  await A.click('label:has(#fps-30)');
  let q = await A.evaluate(()=>{ const S=window.__telao; S.quality='full'; return window.__telaoFns.curQ(); });
  ok(q.fps===30 && q.height===1080 && q.kbps===5200 && q.short==='1080p30', 'fluidez 30 em Full HD: '+JSON.stringify({fps:q.fps,kbps:q.kbps,short:q.short}));
  await A.click('label:has(#fps-60)');
  q = await A.evaluate(()=>{ const S=window.__telao; S.quality='leve'; return window.__telaoFns.curQ(); });
  ok(q.fps===60 && q.height===720 && q.kbps===3750, '720p a 60 fps: kbps '+q.kbps);
  await A.click('label:has(#fps-0)');
  // ---- senha
  const B = await open('B'); await B.fill('#nameInput','Bia'); await B.click('#fixedBox summary'); await B.fill('#fixedName','zomboid crew'); await B.click('#fixedBtn');
  await B.waitForFunction(()=>!document.querySelector('#lobby').hidden && /Senha incorreta/.test(document.querySelector('#lobbyMsg').textContent),null,{timeout:20000}).catch(()=>{});
  ok(/Senha incorreta/.test(await B.textContent('#lobbyMsg')) && !(await B.locator('#room').isVisible()), 'sem a senha não entra: "'+(await B.textContent('#lobbyMsg')).trim().slice(0,45)+'"');
  await B.fill('#passInput','abc'); await B.click('#fixedBtn');
  await B.waitForSelector('#room:not([hidden])',{timeout:20000});
  ok(true, 'com a senha certa entrou na sala fixa');
  // ---- convite por link de sala fixa
  const C = await open('C', '#s-zomboid-crew');
  ok((await C.inputValue('#fixedName'))==='zomboid-crew' && await C.evaluate(()=>document.querySelector('#fixedBox').open), 'link da sala fixa preenche o lobby');
  await C.fill('#nameInput','Caio'); await C.fill('#passInput','abc'); await C.click('#fixedBtn');
  await C.waitForSelector('#room:not([hidden])',{timeout:20000}); await sleep(600);
  ok((await A.locator('#roster .chip').count())===3, 'Caio entrou pelo link; sala com 3');
  // ---- limite de mensagens
  await B.evaluate(()=>{ for(let i=0;i<12;i++) window.__telaoFns.sendMsg({t:'chat',text:'spam '+i}); });
  await sleep(1200);
  const spam = await A.evaluate(()=>window.__telao.log.filter(m=>/^spam/.test(m.text)).length);
  ok(spam>0 && spam<=5, 'host limitou o chat: '+spam+' de 12 mensagens passaram');
  // ---- corrida: dois abrindo a mesma sala fixa ao mesmo tempo
  const R1 = await open('R1'), R2 = await open('R2');
  for (const [p,n] of [[R1,'Rui'],[R2,'Rita']]) { await p.fill('#nameInput',n); await p.click('#fixedBox summary'); await p.fill('#fixedName','corrida'); }
  await Promise.all([R1.click('#fixedBtn'), R2.click('#fixedBtn')]);
  await Promise.all([R1,R2].map(p=>p.waitForSelector('#room:not([hidden])',{timeout:25000})));
  await sleep(800);
  const hosts = await Promise.all([R1,R2].map(p=>p.evaluate(()=>window.__telao.host)));
  ok(hosts.filter(Boolean).length===1, 'corrida de criação: exatamente 1 dono ('+hosts.join(',')+') e os 2 estão na sala');
  // ---- overlay "Reconectando"
  const vis = await A.evaluate(()=>{ const F=window.__telaoFns; F.ensureTile('zz'); F.setRecon('zz',true); const a=!document.querySelector('.recon').hidden; F.setRecon('zz',false); const b=document.querySelector('.recon').hidden; return [a,b]; });
  ok(vis[0]===true && vis[1]===true, 'overlay Reconectando aparece e some');
  console.log('erros de página:', errs.length?errs.slice(0,4):'nenhum');
  await browser.close();

  // ---- aviso de captura preta
  {
    const { browser: b2, errs: e2, open: o2 } = await setup();
    const D = await o2('D','', ()=>{ navigator.mediaDevices.getDisplayMedia = async()=>{ const c=document.createElement('canvas'); c.width=320; c.height=180; const g=c.getContext('2d'); setInterval(()=>{ g.fillStyle='#000'; g.fillRect(0,0,320,180); },50); return c.captureStream(20); }; });
    await D.fill('#nameInput','Dani'); await D.click('#createBtn'); await D.waitForSelector('#room:not([hidden])');
    await D.evaluate(()=>window.__telaoFns.startShare());
    await D.waitForFunction(()=>/só preta/.test(document.body.innerText),null,{timeout:15000}).catch(()=>{});
    ok(/só preta/.test(await D.evaluate(()=>document.body.innerText)), 'avisou que a captura está preta (jogo em tela cheia exclusiva)');
    console.log('erros (preta):', e2.length?e2.slice(0,3):'nenhum');
    await b2.close();
  }
  // ---- OBS com dispositivos falsos
  {
    const { browser: b3, errs: e3, open: o3 } = await setup(['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']);
    const E = await o3('E');
    await E.fill('#nameInput','Edu'); await E.click('#createBtn'); await E.waitForSelector('#room:not([hidden])');
    await E.selectOption('#surfaceSel','obs'); await sleep(1500);
    const lists = await E.evaluate(()=>({ v:[...document.querySelector('#obsVideo').options].map(o=>o.textContent), a:[...document.querySelector('#obsAudio').options].map(o=>o.textContent), boxVisible: !document.querySelector('#obsBox').hidden }));
    ok(lists.boxVisible && lists.v.length>=1 && lists.a.length>=2, 'modo OBS lista dispositivos: vídeo '+JSON.stringify(lists.v)+' áudio '+JSON.stringify(lists.a).slice(0,70));
    ok(await E.evaluate(()=>document.querySelector('#obsAudio').value)==='', 'sem cabo virtual encontrado: áudio fica em "Sem áudio" (não manda o microfone sozinho)');
    // escolhe um áudio e liga o som
    await E.evaluate(()=>{ const sel=document.querySelector('#obsAudio'); sel.value=sel.options[1].value; sel.dispatchEvent(new Event('change')); });
    await E.check('#audioChk');
    await E.evaluate(()=>window.__telaoFns.startShare()); await sleep(1500);
    const tr = await E.evaluate(()=>{ const s=window.__telao.local; return s? { v:s.getVideoTracks().length, a:s.getAudioTracks().length, surface: s.getVideoTracks()[0].getSettings().displaySurface||null } : null; });
    ok(tr && tr.v===1 && tr.a===1 && tr.surface===null, 'transmitindo pela "câmera do OBS" com vídeo e áudio: '+JSON.stringify(tr));
    console.log('erros (obs):', e3.length?e3.slice(0,3):'nenhum');
    await b3.close();
  }
  process.exitCode = fails ? 1 : 0;
  console.log(fails?'FALHAS: '+fails:'TUDO OK');
})().catch(e=>{console.error('ERRO',e);process.exit(1);});
