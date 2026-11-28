/* Roda todos os testes, um depois do outro, e mostra um resumo. Uso: npm test */
const { spawnSync } = require('child_process');
const path = require('path');
const testes = ['salas.js', 'qualidade.js', 'recursos.js', 'retransmissao.js', 'site.js', 'novidades.js'];
let falhas = 0;
for (const t of testes) {
  console.log(`\n=== ${t} ===`);
  const r = spawnSync(process.execPath, [path.join(__dirname, t)], { stdio: 'inherit' });
  if (r.status !== 0) { falhas++; console.log(`>>> ${t}: FALHOU`); }
}
console.log(falhas ? `\n${falhas} arquivo(s) de teste com falha.` : '\nTodos os testes passaram.');
process.exit(falhas ? 1 : 0);
