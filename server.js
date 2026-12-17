const express = require('express');
const path = require('path');

const PUBLIC_FILES = new Map([
  ['/', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
  ['/config.js', { file: 'config.js', contentType: 'application/javascript; charset=utf-8' }],
  ['/sw.js', { file: 'sw.js', contentType: 'application/javascript; charset=utf-8' }],
  ['/peerjs.min.js', { file: 'peerjs.min.js', contentType: 'application/javascript; charset=utf-8' }],
  ['/manifest.webmanifest', { file: 'manifest.webmanifest', contentType: 'application/manifest+json; charset=utf-8' }],
  ['/icon.svg', { file: 'icon.svg', contentType: 'image/svg+xml' }],
  ['/icon-192.png', { file: 'icon-192.png', contentType: 'image/png' }],
  ['/icon-512.png', { file: 'icon-512.png', contentType: 'image/png' }],
]);

function createApp(rootDir = __dirname) {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return res.status(405).type('text/plain').send('Method not allowed');
    }
    const asset = PUBLIC_FILES.get(req.path);
    if (!asset) {
      return res.status(404).type('text/plain').send('Not found');
    }
    res.type(asset.contentType);
    return res.sendFile(path.join(rootDir, asset.file));
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const host = '0.0.0.0';
  const app = createApp(__dirname);
  app.listen(port, host, () => {
    console.log(`Telão running at http://${host}:${port}`);
  });
}

module.exports = { createApp, PUBLIC_FILES };
