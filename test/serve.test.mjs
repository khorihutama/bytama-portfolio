import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { gunzipSync } from 'node:zlib';
import { createSiteServer, parseHeaders } from '../scripts/serve.mjs';
import { sandbox, buildIn } from './helpers.mjs';

const get = (port, path, headers = {}) => new Promise((resolve, reject) => {
  request({ host: '127.0.0.1', port, path, headers }, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
  }).on('error', reject).end();
});

test('parseHeaders applies matching rules in order', () => {
  const h = parseHeaders('/*\n  X-A: 1\n\n/assets/*\n  Cache-Control: immutable\n');
  assert.deepEqual(h('/'), { 'x-a': '1' });
  assert.deepEqual(h('/assets/site.css'), { 'x-a': '1', 'cache-control': 'immutable' });
});

test('local server: gzip, _headers, clean URLs, 404 page', async () => {
  const box = await sandbox();
  await buildIn(box);
  const server = await createSiteServer(box.dist);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  try {
    const home = await get(port, '/', { 'accept-encoding': 'gzip, br' });
    assert.equal(home.status, 200);
    assert.equal(home.headers['content-encoding'], 'gzip');
    assert.match(gunzipSync(home.body).toString(), /<h1 id="h-about">/);
    assert.match(home.headers['content-security-policy'], /script-src 'self' 'sha256-/);
    assert.equal(home.headers['x-frame-options'], 'DENY');
    assert.equal(home.headers['x-content-type-options'], 'nosniff');

    const plain = await get(port, '/');
    assert.equal(plain.headers['content-encoding'], undefined);

    const redirect = await get(port, '/projects/gaji-art');
    assert.equal(redirect.status, 308);
    assert.equal(redirect.headers.location, '/projects/gaji-art/');
    assert.equal((await get(port, '/projects/gaji-art/index.html')).status, 308);
    assert.equal((await get(port, '/projects/gaji-art/')).status, 200);

    const missing = await get(port, '/no/such/page');
    assert.equal(missing.status, 404);
    assert.match(missing.body.toString(), /This page does not exist/);
    assert.equal((await get(port, '/_headers')).status, 404);
    assert.equal((await get(port, '/..%2f..%2fpackage.json')).status === 200, false);
  } finally { server.close(); await box.cleanup(); }
});
