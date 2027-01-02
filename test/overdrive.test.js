import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.chrome = {};
const { overdriveScraper } = await import('../src/extractors/overdrive.js');
const scraper = new overdriveScraper();

test('OverDrive recognizes numeric media URLs with or without a title', () => {
  const url = 'https://www.overdrive.com/media/235104';
  for (const suffix of ['', '/', '/the-hobbit', '?ref=share', '#details']) {
    assert.equal(scraper.isSupported(url + suffix), true, url + suffix);
  }
  assert.equal(scraper.isSupported(url + 'abc'), false);
  assert.equal(scraper.isSupported('https://www.overdrive.com/media/'), false);
});
