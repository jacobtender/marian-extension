import test from 'node:test';
import assert from 'node:assert/strict';
import { fillHardcoverForm } from '../src/popup/hardcoverForm.js';
import { fieldFeedback, fillSummary } from '../src/popup/fillSummary.js';

test('both listening length labels reflect a new or existing duration', async t => {
  const seconds = input('');
  manualForm(t, {}, {
    'Audiobook Duration': { querySelector: selector => selector === '#field-audio-length-total-seconds' ? seconds : null }
  });
  const details = { 'Listening Length Seconds': 95340 };
  const first = await fillHardcoverForm(details);
  assert.equal(seconds.value, '95340');
  assert.deepEqual(new Set(fieldFeedback(first).keys()), new Set(['Listening Length', 'Listening Length Seconds']));
  assert.equal(fillSummary(first), '');
  const repeat = await fillHardcoverForm(details);
  const feedback = fieldFeedback(repeat);
  assert.equal(feedback.get('Listening Length').status, 'matched');
  assert.equal(feedback.get('Listening Length Seconds').status, 'matched');
});

test('already populated ISBNs and publisher are distinguished from newly filled and mismatched fields', () => {
  const unchanged = ['ISBN-10', 'ISBN-13', 'Publisher'];
  const feedback = fieldFeedback({ filled: ['ASIN'], unchanged, conflicts: ['Edition Format'] });
  for (const field of unchanged) {
    assert.equal(feedback.get(field).status, 'matched');
    assert.match(feedback.get(field).title, /Already matches/);
  }
  assert.equal(feedback.get('Edition Format').status, 'mismatched');
  assert.match(feedback.get('Edition Format').title, /different value/);
  assert.equal(feedback.get('ASIN').status, 'filled');
});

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
    MouseEvent: Event,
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

test('ebook spelling and ISBN separators do not cause false mismatches', async t => {
  const format = { ...input(''), tagName: 'BUTTON', textContent: 'E-Book' };
  const isbn10 = input('0-316-07908-1');
  const isbn13 = input('9780316079082');
  manualForm(t, { '#field-isbn-10': isbn10, '#field-isbn-13': isbn13 }, {
    'Reading Format': { querySelector: () => format },
    'Page Count': { querySelector: () => input('673') }
  });
  const result = await fillHardcoverForm({
    'Reading Format': 'Ebook', Pages: '673', 'ISBN-10': '0316079081', 'ISBN-13': '978-0316079082'
  });
  assert.deepEqual(result.unchanged, ['ISBN-10', 'ISBN-13', 'Reading Format', 'Pages']);
  assert.deepEqual(result.conflicts, []);
  assert.equal(isbn10.value, '0-316-07908-1');
  assert.equal(isbn13.value, '9780316079082');
});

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
  assert.equal(fillSummary(repeat), 'Hardcover says this ISBN is already in use.');
});

test('existing contributor roles and cover are preserved without opening controls', async t => {
  const row = {
    querySelector: selector => selector.includes('Remove ') ? { getAttribute: () => 'Remove Joe Abercrombie' } : null,
    querySelectorAll: () => [{ getAttribute: () => 'Contributor role: Author. Click to change.' }]
  };
  manualForm(t, {}, {
    'Authors & Contributions': { querySelectorAll: selector => selector === 'li' ? [row] : [] },
    Cover: { querySelector: selector => selector === 'img' ? {} : null }
  });
  const result = await fillHardcoverForm({ img: 'cover.jpg', Contributors: [{ name: 'Joe Abercrombie', roles: ['Author'] }] });
  assert.deepEqual(result.unchanged, ['Cover', 'Contributors']);
  assert.equal(fieldFeedback(result).get('Cover').status, 'blocked');
  assert.deepEqual(result.filled, []);
});

test('missing controls are reported separately from successful writes', async t => {
  manualForm(t, {});
  const result = await fillHardcoverForm({ ASIN: '0575082453' });
  assert.deepEqual(result.missing, ['ASIN']);
  assert.equal(fieldFeedback(result).get('ASIN').status, 'failed');
  assert.equal(fillSummary(result), '');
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

test('book feedback distinguishes the series name from a changed position', async t => {
  const position = input('3');
  const row = {
    querySelector(selector) {
      if (selector.startsWith('span')) return { textContent: 'First Law World' };
      if (selector.includes('series-details-')) return position;
      return null;
    }
  };
  manualForm(t, {}, { Series: { querySelectorAll: selector => selector === '.py-2' ? [row] : [] } });
  window.location.href = 'https://hardcover.app/books/242555/edit';
  const details = { Series: 'First Law World', 'Series Place': '4' };
  const first = await fillHardcoverForm(details);
  assert.deepEqual(first.filled, ['Series Place']);
  assert.deepEqual(first.unchanged, ['Series']);
  assert.equal(position.value, '4');
  const repeat = await fillHardcoverForm(details);
  assert.deepEqual(repeat.filled, []);
  assert.deepEqual(repeat.unchanged, ['Series', 'Series Place']);
});

test('only corrects Physical Book on an existing edition with matching audio metadata', async t => {
  const edition = input('Audiobook');
  const seconds = input('');
  const format = {
    ...input(''), tagName: 'BUTTON', textContent: 'Physical Book',
    getAttribute: name => name === 'aria-controls' ? 'formats' : null,
    click() {
      document.getElementById = id => id === 'formats' && {
        querySelectorAll: () => [{
          textContent: 'Audiobook', dispatchEvent() {},
          click() { format.textContent = 'Audiobook'; }
        }]
      };
    }
  };
  manualForm(t, { '#field-edition-format': edition }, {
    'Reading Format': { querySelector: () => format },
    'Audiobook Duration': { querySelector: () => format.textContent === 'Audiobook' ? seconds : null }
  });
  const data = { 'Reading Format': 'Audiobook', 'Listening Length Seconds': 95340 };
  assert.deepEqual((await fillHardcoverForm(data)).conflicts, ['Reading Format']);
  window.location.href = 'https://hardcover.app/editions/32604753/edit';
  edition.value = 'Paperback';
  assert.deepEqual((await fillHardcoverForm(data)).conflicts, ['Reading Format']);
  assert.equal(seconds.value, '');
  edition.value = 'Audiobook';
  const result = await fillHardcoverForm(data);
  assert.deepEqual(result.filled, ['Reading Format', 'Listening Length Seconds']);
  assert.equal(seconds.value, '95340');
  assert.deepEqual((await fillHardcoverForm(data)).filled, []);
});

test('a conflicting reading format blocks both duration labels without a failed fill', async t => {
  const physical = { ...input(''), tagName: 'BUTTON', textContent: 'Physical Book' };
  manualForm(t, {}, { 'Reading Format': { querySelector: () => physical } });
  const result = await fillHardcoverForm({ 'Reading Format': 'Audiobook', 'Listening Length Seconds': 95340 });
  assert.deepEqual(result.conflicts, ['Reading Format']);
  assert.deepEqual(result.blocked, ['Listening Length Seconds']);
  assert.equal(fillSummary(result), '');
  assert.match(fieldFeedback(result).get('Listening Length').title, /Select Audiobook/);
  assert.deepEqual(result.missing, []);
  assert.equal(fieldFeedback(result).get('Reading Format').status, 'mismatched');
  for (const name of ['Listening Length', 'Listening Length Seconds']) {
    assert.equal(fieldFeedback(result).get(name).status, 'blocked');
  }
});

test('locked fields, errors and successful writes have separate feedback', async t => {
  const readOnly = { ...input(''), readOnly: true };
  const disabled = { ...input(''), disabled: true };
  const broken = { ...input(''), focus() { throw new Error('Control removed'); } };
  t.mock.method(console, 'warn', () => {});
  manualForm(t, {
    '#field-title': input('Matching title'),
    '#field-isbn-10': readOnly,
    '#field-isbn-13': disabled,
    '#field-asin': broken,
    '#field-edition-format': input('')
  });
  const result = await fillHardcoverForm({
    Title: 'Matching title', 'ISBN-10': '1478964219', 'ISBN-13': '9781478964216',
    ASIN: 'B016N7OX7O', 'Edition Format': 'Audiobook'
  });
  const feedback = fieldFeedback(result);
  assert.equal(feedback.get('Title').status, 'matched');
  assert.equal(feedback.get('ISBN-10').status, 'blocked');
  assert.equal(feedback.get('ISBN-13').status, 'blocked');
  assert.equal(feedback.get('ASIN').status, 'failed');
  assert.equal(feedback.get('Edition Format').status, 'filled');
  assert.equal(readOnly.value, '');
  assert.equal(disabled.value, '');
});

test('adding Narrator preserves Reading and reuses the contributor after a repeat fill', async t => {
  const credits = ['Reading'];
  let open = false;
  const button = {
    getAttribute: key => key === 'aria-controls' ? 'role-picker' : null,
    click() { open = true; },
    get textContent() { return credits.at(-1); }
  };
  const option = {
    textContent: 'Narrator5',
    querySelector: s => s === 'span' ? { textContent: 'Narrator' } : null,
    click() { credits.push('Narrator'); open = false; }
  };
  const panel = { querySelector: s => s.includes('option') ? option : null, querySelectorAll: () => [option] };
  let pending = false;
  const slot = {
    ...button, get textContent() { return credits.at(-1); },
    getAttribute(key) {
      if (key === 'aria-haspopup') return 'dialog';
      if (key === 'aria-expanded') return String(open);
      return button.getAttribute(key);
    }
  };
  const add = {
    textContent: 'Add role', closest: () => null,
    click() { pending = true; open = true; }
  };
  const row = {
    querySelector(selector) {
      if (selector.includes('Reorder')) return { getAttribute: () => 'Reorder Steven Pacey, currently 2' };
      if (selector.includes('Choose a role') && pending && credits.length === 1) return slot;
      return null;
    },
    querySelectorAll: selector => selector === 'button' ? [add] : credits.map(role => ({
      getAttribute: () => 'Contributor role: ' + role + '. Click to change.'
    }))
  };
  manualForm(t, {}, { 'Authors & Contributions': { querySelectorAll: selector => selector === 'li' ? [row] : [] } });
  document.getElementById = id => open && id === 'role-picker' ? panel : null;
  const data = { Contributors: [{ name: 'Steven Pacey', roles: ['Narrator'] }] };
  const first = await fillHardcoverForm(data);
  assert.deepEqual(first.filled, ['Contributors']);
  assert.deepEqual((await fillHardcoverForm(data)).unchanged, ['Contributors']);
  assert.deepEqual(credits, ['Reading', 'Narrator']);
});

test('manual editions never open the mapping editor or infer an Audible ID from the ASIN', async t => {
  const asin = input('');
  manualForm(t, { '#field-asin': asin });
  const details = { ASIN: 'B016N7OX7O', Mappings: { Audible: ['B016N7P4OU:us'] } };
  for (const path of ['/books/example/editions/new/manual', '/books/new_manual']) {
    window.location.href = 'https://hardcover.app' + path;
    const report = await fillHardcoverForm(details);
    assert.deepEqual(report.missing, []);
    assert.equal(report.mappingPrepared, undefined);
    assert.equal(asin.value, details.ASIN);
  }
  window.location.href = 'https://hardcover.app/editions/32604753/edit';
  assert.deepEqual((await fillHardcoverForm({ ASIN: details.ASIN })).missing, []);
});

test('a saved Audible mapping is preserved and the editor stays closed', async t => {
  manualForm(t, {}, { 'External Mappings': { innerText: 'Goodreads: 123\naudible: B016N7P4OU:us' } });
  window.location.href = 'https://hardcover.app/editions/32604753/edit';
  const fill = id => fillHardcoverForm({ Mappings: { Audible: [id] } });
  assert.deepEqual((await fill('B016N7P4OU:us')).unchanged, ['Audible mapping']);
  assert.deepEqual((await fill('B016N7P4OU:uk')).conflicts, ['Audible mapping']);
  assert.deepEqual((await fill('invalid')).blocked, ['Audible mapping']);
});

test('an Audible mapping uses its own ASIN and marketplace, stops before Create and preserves edits', async t => {
  const asin = input('');
  const external = input('');
  const platform = { ...input(''), textContent: 'Platform', click() {}, getAttribute: k => k === 'aria-controls' ? 'platform' : null };
  const market = { ...input(''), textContent: 'Audible.com (US)', getAttribute: k => ({ role: 'combobox', 'aria-controls': 'market' })[k] };
  let open = false;
  const add = { ...input(''), textContent: 'Add mapping', click() { open = true; } };
  const create = { textContent: 'Create', click: t.mock.fn() };
  manualForm(t, { '#field-asin': asin }, { 'External Mappings': {
    innerText: 'goodreads: 26075910',
    querySelectorAll: () => open ? [create] : [add],
    querySelector: selector => selector.includes('listbox') ? platform : selector.includes('combobox') ? market : external
  } });
  globalThis.KeyboardEvent = Event;
  t.after(() => delete globalThis.KeyboardEvent);
  document.getElementById = id => ({ querySelectorAll: () => id === 'platform'
    ? [{ textContent: 'Audible', click() { platform.textContent = this.textContent; } }]
    : [{ textContent: 'Audible.co.uk (UK)', click() { market.textContent = this.textContent; } }]
  });
  window.location.href = 'https://hardcover.app/editions/32604753/edit';
  const details = { ASIN: 'B016N7OX7O', Mappings: { Audible: ['B016N7P4OU:uk'] } };
  const report = await fillHardcoverForm(details);
  assert.deepEqual(report.filled, ['ASIN', 'Audible mapping']);
  assert.equal(asin.value, 'B016N7OX7O');
  assert.equal(external.value, 'B016N7P4OU');
  assert.equal(market.textContent, 'Audible.co.uk (UK)');
  assert.equal(fillSummary(report), 'Review the Audible mapping and click Create on Hardcover.');
  assert.equal(fieldFeedback(report).get('Mappings').status, 'filled');
  assert.deepEqual((await fillHardcoverForm(details)).filled, []);
  external.value = 'draft';
  assert.deepEqual((await fillHardcoverForm(details)).conflicts, ['Audible mapping']);
  assert.equal(external.value, 'draft');
  assert.equal(create.click.mock.callCount(), 0);
});
