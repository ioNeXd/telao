const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createApp } = require('../server');

function request(server, reqPath, method = 'GET') {
  return new Promise((resolve, reject) => {
    const { port } = server.address();
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

function startServer() {
  return new Promise((resolve) => {
    const server = createApp().listen(0, '127.0.0.1', () => resolve(server));
  });
}

test('serves public Telão assets with expected content types', async () => {
  const server = await startServer();
  try {
    const home = await request(server, '/');
    assert.equal(home.status, 200);
    assert.match(home.headers['content-type'], /text\/html/);
    assert.match(home.body, /<title>Telão<\/title>/);

    const peer = await request(server, '/peerjs.min.js');
    assert.equal(peer.status, 200);
    assert.match(peer.headers['content-type'], /application\/javascript/);

    const manifest = await request(server, '/manifest.webmanifest');
    assert.equal(manifest.status, 200);
    assert.match(manifest.headers['content-type'], /application\/manifest\+json/);

    for (const p of ['/config.js', '/sw.js', '/icon.svg', '/icon-192.png', '/icon-512.png']) {
      const res = await request(server, p);
      assert.equal(res.status, 200, `Expected 200 for ${p}`);
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('blocks private files and non-GET/HEAD methods', async () => {
  const server = await startServer();
  try {
    for (const p of ['/server.js', '/package.json', '/tests/run-all.js', '/AGENTS.md']) {
      const res = await request(server, p);
      assert.equal(res.status, 404, `Expected 404 for ${p}`);
    }
    const postRes = await request(server, '/', 'POST');
    assert.equal(postRes.status, 405);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
