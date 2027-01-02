import { getISBN10CheckDigit, getISBN13CheckDigit } from '../shared/isbn.js';

const site = 'https://hardcover.app';
const AMAZON_ASIN = -1;

function validIsbn10(value) {
  return /^\d{9}[\dX]$/.test(value) && getISBN10CheckDigit(value) === value.at(-1);
}

// The sidebar normalizes equivalent ISBN-10 and ISBN-13 values before rendering.
export function editionIdentifiers(details) {
  const clean = value => String(value ?? '').replace(/[\s-]/g, '').toUpperCase();
  const ten = clean(details['ISBN-10']);
  const thirteen = clean(details['ISBN-13']);
  const ids = {};
  if (/^97[89]\d{10}$/.test(thirteen) && getISBN13CheckDigit(thirteen) === thirteen.at(-1)) ids.isbn_13 = thirteen;
  if (validIsbn10(ten)) ids.isbn_10 = ten;

  const asin = String(details.ASIN ?? '').trim().toUpperCase();
  if (/^[A-Z0-9]{10}$/.test(asin)) ids.asin = asin;
  const audible = [details.Mappings?.Audible].flat().filter(id => /^[A-Z0-9]{10}:[a-z]{2}$/.test(id));
  if (audible.length) ids.audible = audible;
  return ids;
}

async function queryEdition({ audible, ...fields }, token) {
  const conditions = Object.entries(fields).map(([field, value]) => ({ [field]: { _eq: value } }));
  if (audible) {
    conditions.push({ asin: { _in: audible.map(id => id.slice(0, 10)) } });
    conditions.push({ book_mappings: { platform_id: { _eq: 32 }, external_id: { _in: audible } } });
  }
  const data = await graphql(token,
    'query MarianEdition($where: editions_bool_exp!) { editions(where: $where, limit: 1) { id } }',
    { where: { _or: conditions } });
  if (!Array.isArray(data.editions)) throw new Error('Hardcover query failed');
  if (!data.editions.length) return null;
  return editionUrl(data.editions[0]?.id);
}

function editionUrl(id) {
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('Invalid edition');
  return site + '/editions/' + id;
}

async function publicLookup(ids) {
  for (const isbn of [ids.isbn_13, ids.isbn_10].filter(Boolean)) {
    const url = site + '/edition/isbn/' + isbn;
    const response = await fetch(url, { method: 'HEAD', credentials: 'omit', signal: AbortSignal.timeout(10000) });
    if (response.status === 404 && !response.redirected) continue;
    if (response.ok && /^https:\/\/hardcover\.app\/books\/[^/?#]+\/editions\/\d+\/?(?:[?#]|$)/.test(response.url)) {
      return response.url;
    }
    throw new Error('Unexpected Hardcover response');
  }
  return null;
}

export async function lookupEdition(ids, token) {
  if (!Object.keys(ids).length) return { state: 'no-id' };
  const url = token ? await queryEdition(ids, token) : await publicLookup(ids);
  if (url) return { state: 'found', url };
  // Physical editions often use their ISBN-10 as their Amazon identifier.
  if (!token && (ids.audible || (ids.asin && ids.asin !== ids.isbn_10))) return { state: 'needs-token' };
  return { state: 'missing' };
}

async function graphql(token, query, variables) {
  if (!token) throw new Error('Hardcover token required');
  const response = await fetch('https://api.hardcover.app/v1/graphql', {
    method: 'POST', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ query, variables })
  });
  if (!response.ok) throw new Error('Hardcover API unavailable');
  const { data, errors } = await response.json();
  if (errors?.length || !data) throw new Error('Hardcover request failed');
  return data;
}

// Hardcover imports by platform. A plain Amazon ASIN is not an Audible ID.
export function importIdentifier(ids, mappings = {}) {
  const isbn = ids.isbn_13 || ids.isbn_10;
  if (isbn) return { platform_id: 8, external_id: isbn };
  if (ids.audible?.length === 1) return { platform_id: 32, external_id: ids.audible[0] };
  if (/^B\d[A-Z0-9]{8}$/.test(ids.asin) || validIsbn10(ids.asin)) {
    return { platform_id: AMAZON_ASIN, external_id: ids.asin };
  }
  for (const [name, platform_id, pattern] of [
    ['Goodreads', 1, /^\d+$/],
    ['Open Library Edition', 3, /^(?:\/books\/)?OL\d+M$/],
    ['Google Books', 20, /^[\w-]+$/]
  ]) {
    const values = [mappings?.[name]].flat().filter(value => value && pattern.test(value));
    if (values.length === 1) return { platform_id, external_id: String(values[0]) };
  }
}

const imports = new Map();

export function upsertBook(entry, token) {
  const key = JSON.stringify(entry);
  if (!imports.has(key)) {
    imports.set(key, runImport(entry, token).finally(() => imports.delete(key)));
  }
  return imports.get(key);
}

async function runImport(entry, token) {
  const data = await graphql(token, `
    mutation MarianAdd($book: CreateBookFromPlatformInput!) {
      upsert_book(book: $book) { status edition_id errors }
    }`, { book: entry });
  let result = data.upsert_book;
  // A queued import must be polled, never submitted again to check progress.
  // Hardcover allows ten minutes for ASIN imports, including Goodreads retries.
  const deadline = Date.now() + (entry.platform_id === AMAZON_ASIN ? 600000 : 120000);
  let interval = 3000;
  while (result?.status === 'fetching' && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, interval));
    interval = Math.min(interval + 1000, 10000);
    const poll = await graphql(token, `
      query MarianImport($entries: [ImportStatusEntryInput!]!) {
        book_import_statuses(entries: $entries) { status edition_id error }
      }`, { entries: [entry] });
    result = poll.book_import_statuses?.[0];
  }
  if (result?.errors?.length || result?.error || result?.status === 'failed') {
    const message = result.errors?.[0] || result.error || 'Hardcover could not import this edition.';
    // A locked ASIN can prevent assignment even when Hardcover found the edition.
    if (result.edition_id) return { state: 'failed', message, url: editionUrl(result.edition_id) };
    return { state: 'failed', message };
  }
  if (result?.status !== 'created' && result?.status !== 'loaded') {
    throw new Error('Import unconfirmed');
  }
  return { state: result.status, url: editionUrl(result.edition_id) };
}
