'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8'
};

// Serves the project root over http (file:// would break the localStorage
// handling the app relies on) and hands back a browser plus a console
// recorder. The app logs its own throw-by-throw tracing to console.log, so
// the recorder only ever fails on errors and page crashes.
async function launchApp() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, rel === '/' ? 'index.html' : rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  const watch = (page) => {
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  };
  const page = await context.newPage();
  watch(page);

  const close = async () => { await browser.close(); await new Promise((r) => server.close(r)); };
  return { browser, context, page, errors, watch, url: `http://127.0.0.1:${server.address().port}/`, close };
}

// The app shows the last dart of a turn for 3s before handing the screen to
// the next player, so callers wait on the DOM rather than guessing.
const TURN_HANDOFF_MS = 3000;

module.exports = { launchApp, TURN_HANDOFF_MS };