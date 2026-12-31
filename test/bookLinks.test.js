import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { bookUrl, faviconUrl, relatedMappings } from '../src/popup/bookLinks.js';

test('Amazon ASIN and regional Audible mapping open distinct editions', () => {
  assert.equal(bookUrl('ASIN', 'B0CW6PQQN9'), 'https://www.amazon.com/dp/B0CW6PQQN9');
  assert.equal(bookUrl('Audible', 'B0CW6N3JFJ:uk'), 'https://www.audible.co.uk/pd/B0CW6N3JFJ');
  assert.equal(bookUrl('Audible', 'B0CW6N3JFJ:xx'), undefined);
});

test('only known sources and valid identifiers produce links', () => {
  assert.equal(bookUrl('Goodreads', 32895513), 'https://www.goodreads.com/book/show/32895513');
  assert.equal(bookUrl('Google Books', 'PYsFzwEACAAJ'), 'https://books.google.com/books?id=PYsFzwEACAAJ');
  const id = 'de305d54-75b4-431b-adb2-eb6b9e546014';
  assert.equal(bookUrl('Storygraph', id), 'https://app.thestorygraph.com/books/' + id);
  assert.equal(bookUrl('Open Library Work', '/books/OL123M'), undefined);
  assert.equal(bookUrl('Open Library Edition', '//example.com'), undefined);
  assert.equal(bookUrl('Goodreads', '123/../../author'), undefined);
  assert.equal(bookUrl('Unknown', '123'), undefined);
});

test('link icons are packaged locally and Audible regions share one asset', () => {
  const us = faviconUrl(bookUrl('Audible', 'B0CW6N3JFJ:us'));
  assert.equal(faviconUrl(bookUrl('Audible', 'B0CW6N3JFJ:uk')), us);
  for (const url of ['https://hardcover.app/', bookUrl('Goodreads', 123), bookUrl('MangaUpdates', 'abc'), bookUrl('Audible', 'B0CW6N3JFJ:uk')]) {
    const path = faviconUrl(url);
    assert.match(path, /^icons\//);
    assert.ok(existsSync(new URL('../src/' + path, import.meta.url)), path);
  }
});

const isbn = '9780132350884';
test('related IDs require the same ISBN and exclude repeated or existing IDs', async t => {
  const edition = {
    key: '/books/OL26222911M', works: [{ key: '/works/OL17618370W' }],
    isbn_13: ['978-0-13-235088-4'],
    identifiers: { goodreads: [3735293, '3735293', 'bad'], google: ['PYsFzwEACAAJ'] },
  };
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://openlibrary.org/isbn/' + isbn + '.json');
    assert.equal(options.credentials, 'omit');
    return Response.json(edition);
  });
  assert.deepEqual(await relatedMappings('invalid'), {});
  assert.equal(fetch.mock.callCount(), 0);
  const existing = { 'Open Library Edition': ['OL26222911M'], 'Google Books': 'PYsFzwEACAAJ' };
  assert.deepEqual(await relatedMappings(isbn, existing), {
    'Open Library Work': ['/works/OL17618370W'], Goodreads: ['3735293']
  });
  const otherView = await relatedMappings(isbn);
  assert.deepEqual(otherView['Google Books'], ['PYsFzwEACAAJ']);
  assert.equal(fetch.mock.callCount(), 1);
});

test('a different edition is ignored', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    key: '/books/OL123M', isbn_13: ['9781508233763']
  }));
  assert.deepEqual(await relatedMappings('9781250363909'), {});
});

test('an unknown ISBN differs from a service outage', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  assert.deepEqual(await relatedMappings('9781508233763'), {});
  fetch.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  await assert.rejects(relatedMappings('9780306406157'), /503/);
  await assert.rejects(relatedMappings('9780306406157'), /503/);
  assert.equal(fetch.mock.callCount(), 3);
});
