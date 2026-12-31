import test from 'node:test';
import assert from 'node:assert/strict';
import { overdriveFormats } from '../src/shared/overdriveFormats.js';

test('same-day OverDrive formats keep their own identifiers and omit duplicates', () => {
  const epub = { name: 'EPUB', isbn: '978-0142402511', onSaleDateUtc: '2020-01-01' };
  const kindle = {
    fulfillmentType: 'kindle', onSaleDateUtc: epub.onSaleDateUtc,
    identifiers: [{ type: 'ASIN', value: 'B012345678' }]
  };
  assert.deepEqual(overdriveFormats({ type: { id: 'ebook' }, formats: [epub, kindle, epub] }), [
    { 'Edition Format': 'EPUB', 'ISBN-13': '9780142402511' },
    { 'Edition Format': 'Kindle', ASIN: 'B012345678' }
  ]);
});

test('OverDrive audio formats retain distinct durations and tolerate missing data', () => {
  const type = { id: 'audiobook' };
  const formats = [{ name: 'MP3', duration: '03:45:01' }, { name: 'Listen', duration: '03:45' }, { name: 'Audio' }];
  assert.deepEqual(overdriveFormats({ type, formats }), [
    { 'Edition Format': 'MP3', 'Listening Length': ['3 Hours', '45 Minutes', '1 Seconds'] },
    { 'Edition Format': 'Listen', 'Listening Length': ['3 Hours', '45 Minutes'] },
    { 'Edition Format': 'Audio' }
  ]);
  assert.deepEqual(overdriveFormats({ type }), []);
});
