const path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const http = require('http'), fs = require('fs');
const os = require('os');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'telao-site-'));
for (const f of ['index.html','sw.js','manifest.webmanifest','config.js','icon.svg','icon-192.png','icon-512.png']) fs.copyFileSync(path.join(ROOT, f), path.join(root, f));
fs.copyFileSync(path.join(__dirname, 'mock-peer.js'), path.join(root, 'peerjs.min.js'));   // PeerJS de mentira, só pro teste
const types = {'.html':'text/html','.js':'application/javascript','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const srv = http.createServer((q,r)=>{ let f = path.join(root, q.url.split('?')[0].replace(/\/$/,'/index.html')); if(!fs.existsSync(f)){ r.writeHead(404); return r.end('nao'); } r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'}); fs.createReadStream(f).pipe(r); });
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) fails++;};
(async()=>{
  await new Promise(r=>srv.listen(8766,r));
  const browser = await chromium.launch({args:['--no-sandbox']});
  const ctx = await browser.newContext();
  const hits=[]; ctx.on('request', q=>hits.push(q.url()));
  await ctx.exposeBinding('__reg', async ()=>true); await ctx.exposeBinding('__unreg', async ()=>{}); await ctx.exposeBinding('__send', async ()=>false);
  const errs=[]; const p = await ctx.newPage(); p.on('pageerror', e=>errs.push(e.message));
  await p.route(/fonts\.(googleapis|gstatic)\.com/, r=>r.abort());
  await p.goto('http://localhost:8766/');
  await p.waitForFunction(()=>!!window.Peer,null,{timeout:15000});
  ok((await p.evaluate(()=>window.__peerSrc||'')).endsWith('/peerjs.min.js') && !hits.some(u=>u.includes('jsdelivr')), 'PeerJS veio do próprio site (nenhum CDN acessado): '+(await p.evaluate(()=>window.__peerSrc)));
  await p.waitForFunction(()=>navigator.serviceWorker && navigator.serviceWorker.controller,null,{timeout:15000}).catch(async()=>{ await p.reload(); await p.waitForFunction(()=>navigator.serviceWorker.controller,null,{timeout:10000}); });
  ok(true, 'service worker ativo e controlando a página');
  const m = await p.evaluate(async()=>{ const r=await fetch('manifest.webmanifest'); return r.json(); });
  ok(m.name==='Telão' && m.icons.length>=3, 'manifest válido: '+m.name+' com '+m.icons.length+' ícones');
  // offline: derruba a rede e recarrega
  await ctx.setOffline(true);
  await p.reload();
  ok(await p.locator('#createBtn').isVisible(), 'recarregou OFFLINE direto do cache e mostrou o lobby');
  ok(await p.evaluate(()=>!!window.Peer), 'PeerJS também veio do cache offline');
  await ctx.setOffline(false);
  const inst = await p.evaluate(()=>!!document.querySelector('link[rel=manifest]'));
  ok(inst, 'página aponta o manifest (instalável como app)');
  console.log('erros de página:', errs.length?errs:'nenhum'); console.log(fails?'FALHAS: '+fails:'TUDO OK');
  process.exitCode = fails ? 1 : 0;
  await browser.close(); srv.close();
})().catch(e=>{console.error('ERRO',e); process.exit(1);});
