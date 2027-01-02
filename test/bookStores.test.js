import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { storeListing } from '../src/shared/bookStores.js';
import { faviconUrl } from '../src/popup/bookLinks.js';
import { editionIdentifiers } from '../src/popup/hardcoverLookup.js';

globalThis.chrome = {};
const { appleBooksScraper } = await import('../src/extractors/appleBooks.js');
const { googlePlayScraper } = await import('../src/extractors/googlePlay.js');
const appleBooks = new appleBooksScraper();
const googlePlay = new googlePlayScraper();
const apple = 'https://books.apple.com/us/book/shadow-ticket/id6744131817';
const play = 'https://play.google.com/store/books/details?id=nlpTEQAAQBAJ&pli=1';
const ebook = '9780698159587';
const audio = '9798217172542';

function page(schema, scripts = [], cache = {}) {
  return {
    querySelectorAll(selector) {
      if (selector.includes('ld+json')) return [{ textContent: '{' }, { textContent: JSON.stringify(schema) }];
      return scripts.map(textContent => ({ textContent }));
    },
    querySelector(selector) {
      if (selector.startsWith('#shoebox')) return { textContent: JSON.stringify(cache) };
    }
  };
}

test('each extractor handles only its own storefront', () => {
  assert.equal(appleBooks.isSupported(play), false);
  assert.equal(googlePlay.isSupported(apple), false);
  assert.notEqual(appleBooks._storage_name, googlePlay._storage_name);
});

test('store URLs preserve the edition, format and Apple storefront, ignoring tracking', () => {
  assert.equal(appleBooks.normalizeUrl(apple + '?l=en'), 'https://books.apple.com/us/book/id6744131817');
  assert.equal(googlePlay.normalizeUrl(play), 'https://play.google.com/store/books/details?id=nlpTEQAAQBAJ');
  assert.equal(googlePlay.normalizeUrl('https://play.google.com/store/books/details/Shadow_Ticket?hl=en&id=nlpTEQAAQBAJ'), googlePlay.normalizeUrl(play));
  assert.notEqual(googlePlay.normalizeUrl(play), googlePlay.normalizeUrl(play.replace('nlpTEQAAQBAJ', 'AQAAAEBKICFgeM')));
  for (const url of [apple, play, 'https://books.apple.com/fr/audiobook/id123']) {
    assert.ok(appleBooks.isSupported(url) || googlePlay.isSupported(url));
    assert.ok(existsSync(new URL('../src/' + faviconUrl(url), import.meta.url)));
  }
  for (const url of ['https://books.apple.com/us/author/jane/id123', apple + 'abc', play.replace('/books/', '/apps/'),
    play.replace('id=', 'other='), play.replace('nlpTEQAAQBAJ', 'bad%2Fid'), 'https://example.org/?q=' + apple]) {
    assert.equal(appleBooks.isSupported(url), false);
    assert.equal(googlePlay.isSupported(url), false);
  }
});

test('Apple ebook fields feed Hardcover ISBN matching and retain the Apple ID', async () => {
  const root = page({ '@type': 'Book', name: 'Shadow Ticket', author: 'Thomas Pynchon', isbn: ebook,
    datePublished: '2025-10-07T00:00:00.000Z', numberOfPages: 304, inLanguage: 'en-US', publisher: 'Penguin' });
  const details = await appleBooks.getDetails(root, apple);
  assert.deepEqual(editionIdentifiers(details), { isbn_13: ebook });
  assert.deepEqual(details.Mappings, { 'Apple Books': ['6744131817'] });
  assert.equal(details['Publication date'], '2025-10-07');
  assert.equal(details.Pages, 304);
  assert.equal(details.Language, 'English');
  assert.equal(details['Reading Format'], 'Ebook');
});

test('Apple audio reads only the matching vendor ID and validates its ISBN checksum', async () => {
  const listing = storeListing('https://books.apple.com/gb/audiobook/id1806549900');
  const schema = { '@type': 'Audiobook', name: 'Shadow Ticket', readBy: 'Edoardo Ballerini', duration: 'PT9H59M49S' };
  const root = vendorIssuedId => page(schema, [], { item: JSON.stringify({ d: [
    { id: '6744131817', attributes: { isbn: ebook } }, { id: listing.id, attributes: { vendorIssuedId } }
  ] }) });
  const details = await appleBooks.getDetails(root(audio), listing.url);
  assert.equal(details['ISBN-13'], audio);
  assert.deepEqual(details['Listening Length'], ['9 Hours', '59 Minutes', '49 Seconds']);
  assert.deepEqual(details.Contributors, [{ name: 'Edoardo Ballerini', roles: ['Narrator'] }]);
  assert.equal((await appleBooks.getDetails(root('9798217172543'), listing.url))['ISBN-13'], undefined);
});

function playScript(id, product) {
  const data = [null, [{ 12: [[id]], 8: product }]];
  return `AF_initDataCallback({key: 'ds:4', data:${JSON.stringify(data)}, sideChannel: {}});`;
}

test('Play ebook uses its details ISBN over the print ISBN and skips incomplete or unrelated records', async () => {
  const listing = storeListing(play);
  const schema = { '@type': 'Book', name: 'Shadow Ticket', author: [{ name: 'Thomas Pynchon' }],
    workExample: { '@type': 'Book', isbn: '9781594206108', datePublished: '2025-10-07' } };
  const product = [['Shadow Ticket']];
  product[13] = [304];
  product[16] = [[['ISBN', [[[null, ebook]]]], ['Publisher', [[[null, 'Penguin']]]]]];
  const root = page(schema, [playScript('other', product), playScript(listing.id, []), playScript(listing.id, product)]);
  const details = await googlePlay.getDetails(root, listing.url);
  assert.equal(details['ISBN-13'], ebook);
  assert.equal(details.Publisher, 'Penguin');
  assert.equal(details.Pages, 304);
  assert.deepEqual(details.Mappings, { 'Google Books': [listing.id] });
  assert.equal((await googlePlay.getDetails(page(schema), listing.url))['ISBN-13'], undefined);
  await assert.rejects(googlePlay.getDetails(page({ ...schema, url: play.replace(listing.id, 'other') }), listing.url));
});

test('Play audiobook accepts array work examples and keeps its ID separate from Google Books', async () => {
  const listing = storeListing('https://play.google.com/store/audiobooks/details?id=AQAAAEBKICFgeM');
  const root = page({ '@type': 'Audiobook', name: 'Shadow Ticket',
    workExample: [{ '@type': 'Audiobook', isbn: audio, duration: 'PT9H59M49S' }] });
  const details = await googlePlay.getDetails(root, listing.url);
  assert.equal(details['ISBN-13'], audio);
  assert.equal(details['Reading Format'], 'Audiobook');
  assert.equal(details['Listening Length'][2], '49 Seconds');
  assert.deepEqual(details.Mappings, { 'Google Play Audiobooks': [listing.id] });
});
