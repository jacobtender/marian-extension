import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { bookUrl, faviconUrl } from '../src/popup/bookLinks.js';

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
