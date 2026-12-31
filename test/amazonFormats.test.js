import test from 'node:test';
import assert from 'node:assert/strict';
import { amazonFormats, listingAsin } from '../src/shared/amazonFormats.js';

test('Amazon uses the listing ASIN, ignoring title and referral segments', () => {
  assert.equal(listingAsin('/Looking-Alaska-John-Green/dp/0142402516/ref=sr_1_8'), '0142402516');
  assert.equal(listingAsin('/gp/product/B000YI1K0C'), 'B000YI1K0C');
  assert.equal(listingAsin('/dp/01424025161'), undefined);
});

test('Amazon lists the open format first and ignores duplicate or invalid alternatives', () => {
  function swatch(dataset, name, href) {
    return {
      dataset,
      closest: () => null,
      querySelector: selector => selector === 'a[href]'
        ? { getAttribute: () => href }
        : { getAttribute: () => null, textContent: name }
    };
  }
  const root = { querySelectorAll: () => [
    swatch({ asin: '0525475060' }, ' Hardcover '),
    swatch({ asin: '0142402516' }, 'Paperback'),
    swatch({ defaultasin: '0525475060' }, 'Hardcover'),
    swatch({}, 'Kindle Format:', '/dp/B000YI1K0C/ref=abc'),
    swatch({ asin: 'bad' }, 'Unavailable')
  ] };
  assert.deepEqual(amazonFormats(root, '0142402516', 'Paperback'), [
    { ASIN: '0142402516', 'Edition Format': 'Paperback' },
    { ASIN: '0525475060', 'Edition Format': 'Hardcover' },
    { ASIN: 'B000YI1K0C', 'Edition Format': 'Kindle' }
  ]);
});
