import test from 'node:test';
import assert from 'node:assert/strict';
import { editionsUrl, readEditions, editionEditPattern, mappedIds } from '../src/shared/goodreadsEditions.js';

globalThis.chrome = {};
const { goodreadsScraper } = await import('../src/extractors/goodreads.js');
const scraper = new goodreadsScraper();
const work = 'https://www.goodreads.com/work/editions/3060926-pride-and-prejudice';

test('Goodreads editions use 100 results and retain paging, filters and fragments', () => {
  assert.equal(scraper.isSupported(work), true);
  assert.equal(scraper.isSupported('https://www.goodreads.com/work/editions/3060926'), true);
  assert.equal(scraper.isSupported('https://www.goodreads.com/work/show/3060926'), false);
  assert.equal(editionsUrl(work), work + '?per_page=100&expanded=true');
  const filtered = work + '?page=2&per_page=10&expanded=false&language_code=eng#list';
  const target = work + '?page=2&per_page=100&expanded=true&language_code=eng#list';
  assert.equal(editionsUrl(filtered), target);
  assert.equal(editionsUrl(target), target);
  assert.equal(scraper.normalizeUrl(filtered), scraper.normalizeUrl(target));
  assert.notEqual(scraper.normalizeUrl(work), scraper.normalizeUrl(target));
  assert.equal(scraper.normalizeUrl('https://www.goodreads.com/book/show/42?ref=abc'),
    'https://www.goodreads.com/book/show/42');
});

test('edition ratings sort highest first with ties in page order and missing counts last', () => {
  function link(path, textContent) {
    return { href: 'https://www.goodreads.com/book/show/' + path, closest: () => ({ textContent, querySelector: () => null, querySelectorAll: () => [] }) };
  }
  const links = [
    link('99.title', 'Average rating: 4.12 (0 ratings)'),
    link('7', 'ISBN 9781441341709'),
    link('12-title', '4.35 (551,536 ratings)'),
    link('12#top', '4.35 (551,536 ratings)'),
    link('8', '3.00 (1 rating)'),
    link('9', '5.00 (1 rating)'),
    link('42?ref=abc', '4.28 (4,024,527 ratings)'),
    link('3bad', ''), { href: work }, { href: 'https://example.org/book/show/100' }
  ];
  const root = { querySelector: () => null, querySelectorAll: () => links };
  assert.deepEqual(readEditions(root), [
    { id: '42', ratings: 4024527 }, { id: '12', ratings: 551536 },
    { id: '8', ratings: 1 }, { id: '9', ratings: 1 },
    { id: '99', ratings: 0 }, { id: '7', ratings: null }
  ]);
});

test('expanded edition rows include format and language when available', () => {
  const rows = [
    { title: 'Pride and Prejudice (Mass Market Paperback)', textContent: 'Edition language:\n English\nAverage rating: 4.36 (33,006 ratings)' },
    { title: 'Orgullo y prejuicio', textContent: 'Classics, Hardcover, 400 pages\nEdition language:SpanishAverage rating: 4.0 (7 ratings)' },
    { title: 'Pride and Prejudice (Kindle Edition)', textContent: 'Average rating: 4.5 (2 ratings)' }
  ];
  const links = rows.map(({ title, textContent }, i) => ({
    href: 'https://www.goodreads.com/book/show/' + (i + 1),
    closest: () => ({ textContent, querySelector: () => ({ textContent: title }) })
  }));
  assert.deepEqual(readEditions({ querySelector: () => null, querySelectorAll: () => links }), [
    { id: '1', format: 'Mass Market Paperback', language: 'English', ratings: 33006 },
    { id: '2', format: 'Hardcover', language: 'Spanish', ratings: 7 },
    { id: '3', format: 'Kindle Edition', ratings: 2 }
  ]);
});

test('comparison is limited to existing Hardcover edition editors', () => {
  for (const path of ['/editions/12/edit', '/editions/13/edit/?tab=1']) {
    assert.ok(editionEditPattern.test('https://hardcover.app' + path));
  }
  for (const path of ['/editions/12', '/books/12/edit', '/editions/12/editing']) {
    assert.ok(!editionEditPattern.test('https://hardcover.app' + path));
  }
});

test('only saved Goodreads mappings count, with a distinct loading state', () => {
  const labels = [];
  const root = { querySelectorAll: () => labels };
  assert.equal(mappedIds(root), null);
  const rows = [];
  labels.push({ textContent: 'External Mappings', parentElement: { querySelectorAll: () => rows } });
  assert.deepEqual(mappedIds(root), []);
  for (const textContent of ['goodreads: 123', 'Goodreads: 456', 'amazon: 789', 'ISBN 10: 1234567890',
    'Goodreads: https://www.goodreads.com/book/show/42046112-recursion = 42046112', 'goodreads: 123abc']) {
    rows.push({ parentElement: { textContent } });
  }
  assert.deepEqual(mappedIds(root), ['123', '456']);
});
