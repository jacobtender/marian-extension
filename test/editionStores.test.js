import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { faviconUrl } from '../src/popup/bookLinks.js';
import { editionIdentifiers } from '../src/popup/hardcoverLookup.js';
import { storeListing } from '../src/shared/bookStores.js';

globalThis.chrome = {};
const { penguinUKScraper } = await import('../src/extractors/penguinUK.js');
const { booktopiaScraper } = await import('../src/extractors/booktopia.js');
const { storytelScraper } = await import('../src/extractors/storytel.js');
const { vizScraper } = await import('../src/extractors/viz.js');
const { indigoScraper } = await import('../src/extractors/indigo.js');
const { simonSchusterScraper } = await import('../src/extractors/simonSchuster.js');

const penguin = new penguinUKScraper();
const booktopia = new booktopiaScraper();
const storytel = new storytelScraper();
const viz = new vizScraper();
const indigo = new indigoScraper();
const simon = new simonSchusterScraper();

const uk = 'https://www.penguin.co.uk/books/476196/shadow-ticket-by-pynchon-thomas/9781529974713';
const au = 'https://www.booktopia.com.au/shadow-ticket-thomas-pynchon/book/9781787336339.html';
const story = 'https://www.storytel.com/tv/books/heartbeat-1309775';
const manga = 'https://www.viz.com/manga-books/manga/one-piece-volume-1-0/product/139';
const ca = 'https://www.indigo.ca/products/the-hunger-games?variant=46209550155986';
const us = 'https://www.simonandschuster.com/books/Good-and-Mad/Rebecca-Traister/9781508258827';

test('each bookstore claims only its product URLs and keeps edition links and local icons', () => {
  const sites = [[penguin, uk], [booktopia, au], [storytel, story], [viz, manga], [indigo, ca], [simon, us]];
  for (const [extractor, url] of sites) {
    const tracked = url + (url.includes('?') ? '&' : '?') + 'utm_source=test#top';
    assert.deepEqual(sites.filter(([site]) => site.isSupported(tracked)), [[extractor, url]]);
    assert.equal(extractor.isSupported(new URL(url).origin + '/search'), false);
    assert.equal(extractor.isSupported('https://example.org/?link=' + url), false);
    assert.equal(extractor.normalizeUrl(tracked), url);
    assert.equal(storeListing(tracked).url, url);
    assert.ok(existsSync(new URL('../src/' + faviconUrl(url), import.meta.url)));
  }
});

function nextPage(pageProps) {
  return { querySelector: () => ({ textContent: JSON.stringify({ props: { pageProps } }) }) };
}

test('Penguin UK chooses the active audiobook over the representative print edition', async () => {
  const page = nextPage({ title: 'Shadow Ticket', currentFormat: 'Audio Download', isbn: '9781529974713',
    authors: [{ name: 'Edoardo Ballerini', role: 'Read by' }],
    titleData: { representativeIsbn: '9781787336339', isbn10: '1787336336', audioLength: 600, totalPages: 304 } });
  const result = await penguin.getDetails(page, uk);
  assert.deepEqual(editionIdentifiers(result), { isbn_13: '9781529974713' });
  assert.deepEqual(result['Listening Length'], ['600 Minutes']);
  assert.deepEqual(result.Contributors[0].roles, ['Narrator']);
  assert.equal(result.Pages, undefined);
  await assert.rejects(penguin.getDetails(page, uk.replace('9781529974713', '9781787336339')));
});

test('Booktopia matches both print identifiers and distinguishes non-ISBN ebook codes', async () => {
  const product = { displayName: 'Shadow Ticket', code: '9781787336339', isbn10: '1787336336',
    bindingFormat: 'Hardcover', numberOfPages: 304, language: 'English' };
  const book = await booktopia.getDetails(nextPage({ product }), au);
  assert.deepEqual(editionIdentifiers(book), { isbn_13: product.code, isbn_10: product.isbn10 });
  assert.equal(book.Pages, 304);
  assert.equal(book.Language, 'English');
  const ebook = await booktopia.getDetails(nextPage({ product: {
    displayName: 'Black Beauty', code: '1230000106423', bindingFormat: 'ePUB'
  } }), 'https://www.booktopia.com.au/black-beauty/ebook/1230000106423.html');
  assert.deepEqual(editionIdentifiers(ebook), {});
  assert.deepEqual(ebook.Mappings.Booktopia, ['1230000106423']);
  assert.equal(ebook['Reading Format'], 'Ebook');
});

test('Booktopia interprets product length as time for digital audiobooks', async () => {
  const page = nextPage({ product: {
    displayName: 'Siddhartha', code: '9798318239847', bindingFormat: 'Digital Audiobook',
    contributors: [{ name: 'Ram Ranjini', role: 'Narrated by' }], productLength: '05:22:39'
  } });
  const audio = await booktopia.getDetails(page, 'https://www.booktopia.com.au/siddhartha/audiobook/9798318239847.html');
  assert.deepEqual(audio['Listening Length'], ['5 Hours', '22 Minutes', '39 Seconds']);
  assert.deepEqual(audio.Contributors[0].roles, ['Narrator']);
});

test('Storytel keeps narration and ISBNs scoped to each format of the selected book', async () => {
  const graph = [
    { '@type': 'Book', '@id': 'urn:storytel:usbn:123', workExample: [] },
    { '@type': 'Book', url: story, name: 'Heartbeat', workExample: [
      { '@type': 'Audiobook', readBy: { name: 'Clare Corbett' }, isbn: '9789180112529', duration: 'PT8H34M' },
      { '@type': 'Book', bookFormat: 'https://schema.org/EBook', isbn: '9789180245388' }
    ] }
  ];
  const root = { querySelectorAll: () => [{ textContent: JSON.stringify({ '@graph': graph }) }] };
  const { formatOptions: [audio, ebook] } = await storytel.getDetails(root, story);
  assert.deepEqual(audio['Listening Length'], ['8 Hours', '34 Minutes']);
  assert.equal(audio['ISBN-13'], '9789180112529');
  assert.equal(ebook['ISBN-13'], '9789180245388');
  assert.equal(ebook.Contributors, undefined);
  assert.equal(ebook['Listening Length'], undefined);
  await assert.rejects(storytel.getDetails(root, story + '9'));
});

test('Indigo preserves the selected variant and rejects stale product metadata', async () => {
  const variant = { id: 46209550155986, sku: '9781138683068', title: 'Hardcover' };
  const root = {
    querySelector: key => ({
      'script[data-selected-variant]': { textContent: JSON.stringify(variant) },
      'h1.product__title': { textContent: 'The Hunger Games' }
    })[key],
    querySelectorAll: key => key.includes(' li') ? [{ textContent: 'ISBN: 9781138683068' }] : []
  };
  const book = await indigo.getDetails(root, ca);
  assert.equal(book.storeUrl, ca);
  assert.equal(book['ISBN-13'], variant.sku);
  await assert.rejects(indigo.getDetails(root, ca + '1'));
  variant.sku = '9781787336339';
  await assert.rejects(indigo.getDetails(root, ca));
});

test('VIZ uses the digital ISBN only on the digital page', async () => {
  const fields = { Release: 'September  2, 2003', 'ISBN-13': '978-1-56931-901-7', 'eISBN-13': '978-1-4215-4525-7' };
  const panel = { querySelectorAll: () => Object.entries(fields).map(([key, value]) =>
    ({ textContent: key, parentElement: { textContent: key + ' ' + value } })) };
  const root = { querySelector: key => {
    if (key === '.o_release-date') return { parentElement: { parentElement: panel } };
    if (key.startsWith('h2')) return { parentElement: { textContent: 'One Piece, Vol. 1' } };
    if (key.startsWith('[id')) return { textContent: 'Paperback' };
  } };
  const print = await viz.getDetails(root, manga);
  assert.equal(print['ISBN-13'], '9781569319017');
  assert.equal(print['Publication date'], '2003-09-02');
  assert.equal((await viz.getDetails(root, manga + '/digital'))['ISBN-13'], '9781421545257');
  delete fields['eISBN-13'];
  assert.equal((await viz.getDetails(root, manga + '/digital'))['ISBN-13'], undefined);
});

test('Simon & Schuster uses the current byline and runtime, ignoring preview credits and print pages', async () => {
  const root = { querySelector: key => key === 'h1' ? { textContent: 'Good and Mad' } : null,
    body: { innerText: [
      'Good and Mad', 'By Preview', 'Good and Mad', 'By Rebecca Traister', 'Read by Rebecca Traister',
      'Unabridged Audio Download', 'Trade Paperback', 'About the Book', 'Description', 'Product Details',
      'Publisher: Simon & Schuster Audio (October 2, 2018)', 'Length: 352 pages',
      'Runtime: 10 hours and 36 minutes', 'ISBN13: 9781508258827'
    ].join('\n') } };
  const book = await simon.getDetails(root, us);
  assert.deepEqual(book.Contributors, [{ name: 'Rebecca Traister', roles: ['Author', 'Narrator'] }]);
  assert.deepEqual(book['Listening Length'], ['10 Hours', '36 Minutes']);
  assert.equal(book.Pages, undefined);
  assert.equal(book.Description, 'Description');
  assert.equal(book['Publication date'], '2018-10-02');
  await assert.rejects(simon.getDetails(root, us.replace('9781508258827', '9781668057568')));
});
