import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { parseRss } from '../scripts/lib/rss.mjs';
import { ROOT, read } from './helpers.mjs';

test('parseRss keeps feed order, decodes entities and CDATA, strips HTML, skips unsafe links', async () => {
  const items = parseRss(await read(join(ROOT, 'test/fixtures/feed.xml')));
  assert.deepEqual(items.map((i) => i.title), [
    'Fixture post one & friends', 'Fixture post two <with> CDATA', 'Fixture post three', 'Fixture post four', 'Fixture post five',
  ]);
  assert.equal(items[0].description, "First post's description.");
  assert.equal(items[1].description, 'HTML inside a description');
  assert.equal(items[0].published, '2026-11-25T01:00:00.000Z');
  assert.ok(items.every((i) => i.link.startsWith('https://')));
});

test('parseRss rejects documents that are not RSS or have no items', () => {
  assert.throws(() => parseRss('<html></html>'), /not an RSS/);
  assert.throws(() => parseRss('<rss version="2.0"><channel></channel></rss>'), /no usable items/);
});
