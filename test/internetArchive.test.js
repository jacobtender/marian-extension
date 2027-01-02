import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { bookUrl, faviconUrl } from '../src/popup/bookLinks.js';
import { editionIdentifiers, importIdentifier } from '../src/popup/hardcoverLookup.js';

globalThis.chrome = {};
globalThis.Image = class {
  set src(url) {
    this.naturalWidth = 540;
    this.naturalHeight = 627;
    this.onload();
  }
};
const { internetArchiveScraper } = await import('../src/extractors/internetArchive.js');
const extractor = new internetArchiveScraper();
const id = 'bwb_O8-BRZ-537';
const url = 'https://archive.org/details/' + id;
const reader = url + '/page/n5/mode/2up';
const record = { identifier: id, mediatype: 'texts', title: 'Walker Evans, America' };
const page = metadata => ({ querySelector: () => ({ value: JSON.stringify({ metadata }) }) });

test('Internet Archive reader navigation preserves the item and drops search and page state', () => {
  for (const href of [url, reader, reader + '?view=theater#top', url + '/mode/1up', url + '/page/12/search/evans']) {
    assert.ok(extractor.isSupported(href));
    assert.equal(extractor.normalizeUrl(href), url);
  }
  for (const href of [url + '/extra', 'https://archive.org/details/', 'https://archive.org/download/' + id,
    'https://archive.org/details/../metadata', 'https://example.org/?link=' + reader]) {
    assert.equal(extractor.isSupported(href), false);
  }
  assert.equal(bookUrl('Internet Archive', id), url);
  assert.equal(bookUrl('Internet Archive', '../other'), undefined);
  assert.ok(existsSync(new URL('../src/' + faviconUrl(url), import.meta.url)));
});

test('Internet Archive preserves catalog pagination and edition mappings for Walker Evans, America', async () => {
  const result = await extractor.getDetails(page({
    ...record, creator: 'Evans, Walker, 1903-1975', date: '1991', publicdate: '2023-03-10',
    publisher: 'New York : Rizzoli', language: 'eng', isbn: '0847813444', imagecount: '198',
    description: ['37 p., 123 p. of plates : 28 cm', 'Translation of: Walker Evans, Amerika'],
    openlibrary_edition: 'OL1889243M', openlibrary_work: 'OL35143W', lccn: '90050849',
    'external-identifier': ['urn:oclc:record:1413390834', 'urn:lcp:unrelated']
  }), reader);
  assert.equal(result.Title, record.title);
  assert.deepEqual(result.Contributors, [{ name: 'Walker Evans', roles: ['Author'] }]);
  assert.equal(result.Publisher, 'Rizzoli');
  assert.equal(result.Language, 'English');
  assert.equal(result['Publication date'], '1991');
  assert.equal(result.Pages, undefined);
  assert.equal(result.Pagination, '37 p., 123 p. of plates : 28 cm');
  assert.equal(result.Description, 'Translation of: Walker Evans, Amerika');
  assert.deepEqual(editionIdentifiers(result), { isbn_10: '0847813444' });
  assert.deepEqual(result.Mappings, {
    'Internet Archive': [id], 'Open Library Edition': ['OL1889243M'], 'Open Library Work': ['OL35143W'],
    LCCN: ['90050849'], 'OCLC/WorldCat': ['1413390834']
  });
  assert.ok(result.img.includes('/services/img/' + id + '/'));
});

test('Internet Archive keeps a matching ISBN pair and never chooses between distinct bindings', async () => {
  const isbn = ['0-8478-1344-4', '9780847813445', '9780847813446'];
  const first = await extractor.getDetails(page({ ...record, isbn, description: 'xii, 350 pages : 22 cm' }), url);
  assert.deepEqual(editionIdentifiers(first), { isbn_10: '0847813444', isbn_13: '9780847813445' });
  assert.equal(first.Pages, 350);
  const second = await extractor.getDetails(page({ ...record, isbn: [...isbn, '9781787336339 (hardback)'] }), url);
  assert.deepEqual(editionIdentifiers(second), {});
  assert.ok(second['Listed ISBNs'].includes('9781787336339'));
});

test('Internet Archive fetches the active record if the embedded page is stale', async t => {
  t.mock.method(globalThis, 'fetch', async address => {
    assert.equal(address, 'https://archive.org/metadata/prideprejudice00aust');
    return { ok: true, json: async () => ({ metadata: {
      identifier: 'prideprejudice00aust', mediatype: 'texts', title: 'Pride and prejudice',
      creator: ['Austen, Jane, 1775-1817', 'Thomson, Hugh, 1860-1920, ill'],
      openlibrary_edition: 'OL7173379M', openlibrary_work: 'OL66554W'
    } }) };
  });
  const result = await extractor.getDetails(page(record), 'https://archive.org/details/prideprejudice00aust');
  assert.deepEqual(result.Contributors, [
    { name: 'Jane Austen', roles: ['Author'] }, { name: 'Hugh Thomson', roles: ['Illustrator'] }
  ]);
  assert.deepEqual(importIdentifier(editionIdentifiers(result), result.Mappings),
    { platform_id: 3, external_id: 'OL7173379M' });
});

test('Internet Archive rejects non-text items and mismatched metadata', async t => {
  await assert.rejects(extractor.getDetails(page({ ...record, mediatype: 'movies' }), reader));
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ metadata: record }) }));
  await assert.rejects(extractor.getDetails(page(record), url + '2'));
});
