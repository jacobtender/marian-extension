import test from 'node:test';
import assert from 'node:assert/strict';
import { editionIdentifiers, lookupEdition, importIdentifier, upsertBook } from '../src/popup/hardcoverLookup.js';

const ids = { isbn_13: '9780141439518', isbn_10: '0141439513' };
const asin = 'B012345678';
const edition = 'https://hardcover.app/books/pride-and-prejudice/editions/42';
const missing = { status: 404, redirected: false };
const success = data => api({ data });
const api = json => ({ ok: true, json: async () => json });

test('accepts valid edition identifiers and excludes malformed input', () => {
  assert.deepEqual(editionIdentifiers({
    'ISBN-13': '978-0-14-143951-8', 'ISBN-10': '0-14-143951-3',
    ASIN: asin.toLowerCase(), Mappings: { Audible: [asin + ':us', 'invalid'] }
  }), { ...ids, asin, audible: [asin + ':us'] });
  assert.deepEqual(editionIdentifiers({
    'ISBN-13': '9780141439519', 'ISBN-10': '0141439512', ASIN: 'bad', Mappings: { Goodreads: ['123'] }
  }), {});
});

test('public lookup checks both ISBNs and links to a matching edition', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async url =>
    url.endsWith(ids.isbn_10) ? { ok: true, url: edition } : missing);
  assert.deepEqual(await lookupEdition(ids), { state: 'found', url: edition });
  assert.deepEqual(fetch.mock.calls.map(c => c.arguments[0]), [
    'https://hardcover.app/edition/isbn/9780141439518', 'https://hardcover.app/edition/isbn/0141439513'
  ]);
});

test('only confirmed misses allow adding and distinct ASINs need verification', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => missing);
  assert.equal((await lookupEdition({})).state, 'no-id');
  assert.equal((await lookupEdition({ asin })).state, 'needs-token');
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal((await lookupEdition({ ...ids, asin })).state, 'needs-token');
  assert.deepEqual(await lookupEdition({ ...ids, asin: ids.isbn_10 }), {
    state: 'missing'
  });
});

test('unexpected responses, redirects, and service failures never signal a missing edition', async t => {
  for (const response of [{ status: 403 }, { ...missing, redirected: true },
    { ok: true, url: 'https://hardcover.app/login' }, { ok: true, url: 'https://example.org/books/a/editions/1' }]) {
    t.mock.method(globalThis, 'fetch', async () => response);
    await assert.rejects(lookupEdition(ids));
  }
});

test('API checks all ISBN, ASIN and Audible candidates together', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => api({ data: { editions: [{ id: 42 }] } }));
  const result = await lookupEdition({ ...ids, asin, audible: ['B987654321:uk'] }, 'example');
  assert.deepEqual(result, { state: 'found', url: 'https://hardcover.app/editions/42' });
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://api.hardcover.app/v1/graphql');
  assert.equal(options.headers.Authorization, 'Bearer example');
  assert.equal(options.redirect, 'error');
  assert.deepEqual(JSON.parse(options.body).variables.where._or, [
    { isbn_13: { _eq: ids.isbn_13 } }, { isbn_10: { _eq: ids.isbn_10 } }, { asin: { _eq: asin } },
    { asin: { _in: ['B987654321'] } },
    { book_mappings: { platform_id: { _eq: 32 }, external_id: { _in: ['B987654321:uk'] } } }
  ]);
});

test('ASIN misses do not open a search or mislabel ASIN as ISBN', async t => {
  t.mock.method(globalThis, 'fetch', async () => api({ data: { editions: [] } }));
  assert.deepEqual(await lookupEdition({ asin }, 'example'), { state: 'missing' });
});

test('API errors and malformed responses do not offer to create duplicates', async t => {
  for (const response of [{ ok: false }, api({}), api({ errors: [{}], data: { editions: [] } }),
    api({ data: { editions: [{}] } })]) {
    t.mock.method(globalThis, 'fetch', async () => response);
    await assert.rejects(lookupEdition({ asin }, 'example'));
  }
});

test('imports prefer ISBN and distinguish regional Audible IDs from Amazon ASINs', () => {
  assert.deepEqual(importIdentifier({ ...ids, asin }), { platform_id: 8, external_id: ids.isbn_13 });
  assert.deepEqual(importIdentifier({ asin, audible: [asin + ':us'] }), { platform_id: 32, external_id: asin + ':us' });
  assert.deepEqual(importIdentifier({}, { Goodreads: ['123'] }), { platform_id: 1, external_id: '123' });
  assert.deepEqual(importIdentifier({ asin }), { platform_id: -1, external_id: asin });
  assert.equal(importIdentifier({}, { Goodreads: ['123', '456'] }), undefined);
});

test('upsert returns the existing edition without starting another import', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => success({ upsert_book: { status: 'loaded', edition_id: 91 } }));
  const entry = importIdentifier(ids);
  await assert.rejects(upsertBook(entry, ''));
  const result = await upsertBook(entry, 'example');
  assert.deepEqual(result, { state: 'loaded', url: 'https://hardcover.app/editions/91' });
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://api.hardcover.app/v1/graphql');
  assert.equal(options.headers.Authorization, 'Bearer example');
  const { query, variables } = JSON.parse(options.body);
  assert.match(query, /mutation .*upsert_book/s);
  assert.deepEqual(variables, { book: { platform_id: 8, external_id: ids.isbn_13 } });
});

test('queued imports share one mutation and poll by the submitted identifier', async t => {
  t.mock.method(globalThis, 'setTimeout', callback => callback());
  const entry = importIdentifier({ audible: [asin + ':uk'] });
  const fetch = t.mock.method(globalThis, 'fetch', async (_, options) => {
    const { query, variables } = JSON.parse(options.body);
    if (query.includes('upsert_book')) return success({ upsert_book: { status: 'fetching' } });
    assert.match(query, /query .*book_import_statuses/s);
    assert.deepEqual(variables, { entries: [entry] });
    return success({ book_import_statuses: [{ status: 'created', edition_id: 92 }] });
  });
  const pending = upsertBook(entry, 'example');
  assert.equal(upsertBook(entry, 'example'), pending);
  assert.deepEqual(await pending, { state: 'created', url: 'https://hardcover.app/editions/92' });
  assert.equal(fetch.mock.callCount(), 2);
});

test('failed and ambiguous imports never claim success or automatically resubmit', async t => {
  const entry = importIdentifier(ids);
  const fetch = t.mock.method(globalThis, 'fetch', async () => success({ upsert_book: { status: 'failed', errors: ['No data'] } }));
  assert.deepEqual(await upsertBook(entry, 'example'), { state: 'failed', message: 'No data' });
  fetch.mock.mockImplementation(async () => success({ upsert_book: { status: 'created', edition_id: null } }));
  await assert.rejects(upsertBook(entry, 'example'));
  fetch.mock.mockImplementation(async () => ({ ok: false }));
  await assert.rejects(upsertBook(entry, 'example'));
  assert.equal(fetch.mock.callCount(), 3);
});

test('Amazon imports accept the same ASIN formats as the Hardcover add form', () => {
  const entry = value => importIdentifier(editionIdentifiers({ ASIN: value }));
  assert.deepEqual(entry('  b012345678 '), { platform_id: -1, external_id: asin });
  assert.deepEqual(entry(ids.isbn_10), { platform_id: -1, external_id: ids.isbn_10 });
  for (const invalid of ['BBBBBBBBBB', '0141439512', 'B012-345678', 'B012345678:us']) {
    assert.equal(entry(invalid), undefined);
  }
});

test('Amazon upsert and status checks use the bare ASIN and preserve a locked match', async t => {
  t.mock.method(globalThis, 'setTimeout', callback => callback());
  const expected = { platform_id: -1, external_id: asin };
  const fetch = t.mock.method(globalThis, 'fetch', async (_, options) => {
    const { query, variables } = JSON.parse(options.body);
    if (query.includes('upsert_book')) {
      assert.deepEqual(variables.book, expected);
      return success({ upsert_book: { status: 'fetching' } });
    }
    assert.deepEqual(variables.entries, [expected]);
    return success({ book_import_statuses: [{ status: 'failed', error: 'ASIN locked', edition_id: 42 }] });
  });
  assert.deepEqual(await upsertBook(importIdentifier({ asin }), 'example'), {
    state: 'failed', message: 'ASIN locked', url: 'https://hardcover.app/editions/42'
  });
  assert.equal(fetch.mock.callCount(), 2);
});
