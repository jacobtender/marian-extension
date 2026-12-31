import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import publishers from '../src/shared/publishers.json' with { type: 'json' };
import { publisherKey, publisherLink, publisherSearchUrl } from '../src/popup/publisherLinks.js';

test('publisher names and imprints are unique and every search has a local favicon', () => {
  const names = new Set();
  for (const { name, imprints, searchUrl, favicon } of publishers) {
    assert.ok(Array.isArray(imprints));
    for (const alias of [name, ...imprints]) {
      const key = publisherKey(alias);
      assert.ok(key && !names.has(key), 'Empty or duplicate publisher name: ' + alias);
      names.add(key);
    }
    assert.match(searchUrl, /^https:\/\/[a-z0-9.-]+\//i);
    assert.match(searchUrl, /\{(title|isbn|author)\}/);
    const url = publisherSearchUrl(searchUrl, { title: 'Book', isbn: '9780132350884', author: 'Author' });
    assert.equal(new URL(url).protocol, 'https:');
    assert.match(favicon, /^[\w.-]+\.(png|ico|svg)$/i);
    assert.ok(existsSync(new URL('../src/icons/third-party/favicons/' + favicon, import.meta.url)), favicon);
  }
});

test('publisher links match complete normalized names and preserve the title', () => {
  const Title = 'Books & Books #1 + more?';
  for (const Publisher of ['Random House Audio', ' RANDOM  HOUSE–audio ', 'Alfred A Knopf', 'Alfred A. Knopf']) {
    const { url, icon } = publisherLink({ Publisher, Title });
    assert.equal(new URL(url).hostname, 'www.penguinrandomhouse.com');
    assert.equal(new URL(url).searchParams.get('q'), Title);
    assert.ok(icon.endsWith('www.penguinrandomhouse.com.ico'));
  }
  const harper = publisherLink({ Publisher: 'Harper Voyager', Title });
  assert.equal(new URL(harper.url).hostname, 'www.harpercollins.com');
  assert.ok(harper.icon.endsWith('www.harpercollins.com.png'));
  assert.equal(publisherLink({ Publisher: 'Other Random House', Title }), undefined);
  assert.equal(publisherLink({ Publisher: 'HarperCollins', Title: ' ' }), undefined);
});

test('templates support repeated fields, path and query values, and missing metadata', () => {
  const template = 'https://example.org/books/{isbn}?q={title}&by={author}&id={isbn}';
  const fields = { isbn: '9780132350884', author: 'A & B', title: 'A/B #1?' };
  const url = new URL(publisherSearchUrl(template, fields));
  assert.equal(url.pathname, '/books/' + fields.isbn);
  assert.deepEqual(Object.fromEntries(url.searchParams), { q: fields.title, by: fields.author, id: fields.isbn });
  assert.equal(publisherSearchUrl(template, { title: 'Book' }), undefined);
  assert.equal(publisherSearchUrl('https://example.org/{unknown}', fields), undefined);
});
