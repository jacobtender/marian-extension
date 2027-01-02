import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { storeListing } from '../src/shared/bookStores.js';
import { faviconUrl } from '../src/popup/bookLinks.js';
import { publisherLink } from '../src/popup/publisherLinks.js';
import { editionIdentifiers } from '../src/popup/hardcoverLookup.js';

globalThis.chrome = {};
globalThis.Image = class {
  set src(url) {
    this.naturalWidth = 800;
    this.naturalHeight = 1200;
    this.onload();
  }
};
const { hachetteScraper } = await import('../src/extractors/hachette.js');
const { harperCollinsScraper } = await import('../src/extractors/harperCollins.js');
const { macmillanScraper } = await import('../src/extractors/macmillan.js');
const hachette = new hachetteScraper();
const harper = new harperCollinsScraper();
const macmillan = new macmillanScraper();

const fifthSeason = 'https://www.hachettebookgroup.com/titles/n-k-jemisin/the-fifth-season/9780316229302/';
const alchemist = 'https://www.harpercollins.com/products/the-alchemist-paulo-coelho?variant=32122391101474';
const women = 'https://us.macmillan.com/books/9781250317957/thewomen/';

test('publisher links preserve the selected edition and remove tracking', () => {
  for (const [site, url, imprint] of [
    [hachette, fifthSeason, 'Orbit'], [harper, alchemist, 'HarperOne'], [macmillan, women, 'Macmillan Audio']
  ]) {
    const tracked = url + (url.includes('?') ? '&' : '?') + 'lens=example#title';
    assert.ok(site.isSupported(tracked));
    assert.equal(site.normalizeUrl(tracked), url);
    assert.equal(storeListing(tracked).url, url);
    assert.ok(existsSync(new URL('../src/' + faviconUrl(url), import.meta.url)));
    const search = publisherLink({ Title: 'Novel', Publisher: imprint });
    assert.equal(new URL(search.url).origin, new URL(url).origin);
    assert.equal(site.isSupported(search.url), false);
    assert.equal(site.isSupported('https://example.org/?next=' + url), false);
  }
  assert.equal(hachette.isSupported(fifthSeason.replace('9780316229302/', '')), false);
  assert.equal(macmillan.isSupported(women.replace('9781250317957/', '')), false);
  assert.equal(harper.isSupported('https://www.harpercollins.com/products/'), false);
});

function hachettePage(isbn, format, credits) {
  const data = { name: 'The Fifth Season', isbn, bookFormat: 'http://schema.org/Paperback',
    numberOfPages: '512', author: credits.map(([name]) => ({ name })) };
  return {
    querySelector: selector => selector.startsWith('#') ? { textContent: JSON.stringify(data) } : { textContent: format },
    querySelectorAll: selector => selector === 'dt' ? [] : credits.map(([textContent, role]) => ({
      textContent, parentElement: { firstChild: { textContent: role } }
    }))
  };
}

test('Hachette prefers the active format and rejects stale structured data', async () => {
  const page = hachettePage('9780316229302', 'ebook', [['N. K. Jemisin', 'By']]);
  const result = await hachette.getDetails(page, fifthSeason);
  assert.equal(result['Reading Format'], 'Ebook');
  assert.deepEqual(editionIdentifiers(result), { isbn_13: '9780316229302' });
  assert.equal(result.Pages, 512);
  await assert.rejects(hachette.getDetails(page, fifthSeason.replace('9780316229302', '9780316229296')));
});

test('Hachette separates narrators from authors and omits print pagination on audio', async () => {
  const page = hachettePage('9781478900832', 'Audiobook Download (Unabridged)',
    [['N. K. Jemisin', 'By'], ['Robin Miles', 'Read by']]);
  const result = await hachette.getDetails(page, fifthSeason.replace('9780316229302', '9781478900832'));
  assert.equal(result.Pages, undefined);
  assert.deepEqual(result.Contributors, [
    { name: 'N. K. Jemisin', roles: ['Author'] }, { name: 'Robin Miles', roles: ['Narrator'] }
  ]);
});

test('HarperCollins selects the matching Shopify offer and checks it against the rendered ISBN', async () => {
  const offers = [
    { url: alchemist + '5', sku: '9780316229302' },
    { url: alchemist, sku: '9780062315007' }
  ];
  const fields = ['ISBN: 9780062315007', 'ISBN 10: 0062315005', 'On Sale: April 15, 2014', 'Pages: 208'];
  const root = {
    querySelector: selector => selector === 'h1' ? { textContent: 'The Alchemist' } : null,
    querySelectorAll(selector) {
      if (selector.startsWith('script')) return [{ textContent: JSON.stringify({ '@type': 'Product', offers }) }];
      if (selector.startsWith('li')) return fields.map(textContent => ({ textContent, childElementCount: 0 }));
      if (selector.startsWith('select')) return [{ textContent: 'Paperback', value: '32122391101474' }];
      return [];
    }
  };
  const result = await harper.getDetails(root, alchemist);
  assert.deepEqual(editionIdentifiers(result), { isbn_13: '9780062315007', isbn_10: '0062315005' });
  assert.equal(result['Publication date'], '2014-04-15');
  assert.equal(result.Pages, 208);
  assert.equal(result.storeUrl, alchemist);
  await assert.rejects(harper.getDetails(root, alchemist + '5'));
  fields[0] = 'ISBN: 9780316229302';
  await assert.rejects(harper.getDetails(root, alchemist));
});

test('Macmillan reads the selected edition, separates credits and stops before reviews', async () => {
  const page = {
    body: { innerText: ['Author: Kristin Hannah; read by Julia Whelan', 'On Sale', '02/06/2024',
      'Book Details', 'Synopsis', 'Imprint Publisher', 'Macmillan Audio', 'ISBN', '9781250317957',
      'In The News', 'Review'].join('\n') },
    querySelector: selector => selector === 'h1' ? { textContent: 'The Women' } : null,
    querySelectorAll: () => []
  };
  const result = await macmillan.getDetails(page, women);
  assert.equal(result['Publication date'], '2024-02-06');
  assert.equal(result['Reading Format'], 'Audiobook');
  assert.equal(result.Description, 'Synopsis');
  assert.equal(result.Publisher, 'Macmillan Audio');
  assert.equal(result.img, 'https://mpd-biblio-covers.imgix.net/9781250317957.jpg');
  assert.deepEqual(result.Contributors[1], { name: 'Julia Whelan', roles: ['Narrator'] });
  await assert.rejects(macmillan.getDetails(page, women.replace('9781250317957', '9781250178640')));
});

test('Macmillan reads Murdle’s single trade paperback format without a dropdown', async () => {
  const url = 'https://us.macmillan.com/books/9781250892317/murdlevolume1/';
  const page = {
    body: { innerText: ['Author: G. T. Karber', '$18.00', 'Trade Paperback', 'Format', 'Buy This Book From:',
      'Page Count', '384', 'On Sale', '06/13/2023', 'ISBN', '9781250892317'].join('\n') },
    querySelector: selector => selector === 'h1' ? { textContent: 'Murdle: Volume 1' } : null,
    querySelectorAll: () => []
  };
  const result = await macmillan.getDetails(page, url);
  assert.equal(result['Edition Format'], 'Trade Paperback');
  assert.equal(result['Reading Format'], 'Physical Book');
  assert.equal(result.Pages, 384);

  page.body.innerText = page.body.innerText.replace('Trade Paperback', 'eBook');
  const ebook = await macmillan.getDetails(page, url);
  assert.equal(ebook['Reading Format'], 'Ebook');
  page.querySelectorAll = () => [{ value: '9781250892317', textContent: 'Hardcover' }];
  assert.equal((await macmillan.getDetails(page, url))['Edition Format'], 'Hardcover');
});
