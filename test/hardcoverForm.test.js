import test from 'node:test';
import assert from 'node:assert/strict';
import { fillHardcoverForm } from '../src/popup/hardcoverForm.js';
import { fillSummary } from '../src/popup/fillSummary.js';

function manualForm(t, controls, sections = {}) {
  const labels = Object.entries(sections).map(([textContent, section]) => ({
    textContent, parentElement: { classList: { contains: name => name === 'border-t' }, ...section }
  }));
  const globals = {
    window: { location: { href: 'https://hardcover.app/books/example/editions/new/manual' }, getComputedStyle: () => ({}) },
    document: { querySelector: selector => controls[selector], querySelectorAll: s => s === 'label' ? labels : [] },
    HTMLElement: class {},
    HTMLInputElement: class {},
    HTMLTextAreaElement: class {},
    InputEvent: Event
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    globalThis[key] = value;
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
}

function input(value) {
  return {
    tagName: 'INPUT', type: 'text', value, focus() {}, dispatchEvent() {},
    getAttribute: () => null, closest: () => null,
    getBoundingClientRect: () => ({ width: 100, height: 20 })
  };
}

test('an edition fill only counts changes and preserves conflicting values on repeat', async t => {
  const asin = input('');
  const isbn = input('9780575082458');
  manualForm(t, { '#field-title': input('Best Served Cold'), '#field-asin': asin, '#field-isbn-13': isbn }, {
    'This edition has no ISBN': { innerText: 'This ISBN is in use by Best Served Cold (30425774)' }
  });
  const details = { Title: 'Best Served Cold', ASIN: '0575082453', 'ISBN-13': '9780142402511' };
  const first = await fillHardcoverForm(details);
  assert.deepEqual(first.filled, ['ASIN']);
  assert.deepEqual(first.unchanged, ['Title']);
  assert.deepEqual(first.conflicts, ['ISBN-13']);
  assert.equal(asin.value, details.ASIN);
  assert.equal(isbn.value, '9780575082458');
  const repeat = await fillHardcoverForm(details);
  assert.deepEqual(repeat.filled, []);
  assert.match(fillSummary(repeat), /No fields changed.*Kept existing values for ISBN-13.*already in use/);
});

test('existing contributor roles and cover are preserved without opening controls', async t => {
  const row = {
    querySelector: () => ({ getAttribute: () => 'Remove Joe Abercrombie' }),
    querySelectorAll: () => [{ getAttribute: () => 'Contributor role: Author. Click to change.' }]
  };
  manualForm(t, {}, {
    'Authors & Contributions': { querySelectorAll: selector => selector === 'li' ? [row] : [] },
    Cover: { querySelector: selector => selector === 'img' ? {} : null }
  });
  const result = await fillHardcoverForm({ img: 'cover.jpg', Contributors: [{ name: 'Joe Abercrombie', roles: ['Author'] }] });
  assert.deepEqual(result.unchanged, ['Cover', 'Contributors']);
  assert.deepEqual(result.filled, []);
});

test('missing controls are reported separately from successful writes', async t => {
  manualForm(t, {});
  const result = await fillHardcoverForm({ ASIN: '0575082453' });
  assert.deepEqual(result.missing, ['ASIN']);
  assert.match(fillSummary(result), /Could not fill ASIN/);
});

test('language selection uses only the dialog opened by the control', async t => {
  const control = {
    ...input(''), tagName: 'BUTTON', textContent: 'Select the language...',
    getAttribute: key => key === 'aria-controls' ? 'language-dialog' : null,
    click() { this.open = true; }
  };
  const options = ['English, Old', 'English'].map(textContent => ({
    textContent, querySelector: () => null,
    click() { control.textContent = textContent; }
  }));
  const dialog = {
    querySelector: selector => selector.includes('option') ? options[0] : null,
    querySelectorAll: () => options
  };
  manualForm(t, {}, {
    'Primary Language': { querySelector: selector => selector.includes('aria-haspopup="dialog"') ? control : null }
  });
  document.getElementById = id => control.open && id === 'language-dialog' ? dialog : null;
  const result = await fillHardcoverForm({ Language: 'English' });
  assert.deepEqual(result.filled, ['Language']);
  assert.equal(control.textContent, 'English');
  const repeated = await fillHardcoverForm({ Language: 'English' });
  assert.deepEqual(repeated.unchanged, ['Language']);
});
