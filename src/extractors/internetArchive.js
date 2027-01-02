import { Extractor } from './AbstractExtractor.js';
import { getISBN10CheckDigit, getISBN13CheckDigit } from '../shared/isbn.js';
import { addContributor, addMapping, cleanText, getCoverData, getFormattedText } from '../shared/utils.js';
import { parseJson } from '../shared/storeDetails.js';

const itemUrl = /^https:\/\/archive\.org\/details\/([\w-][\w.-]*)(?:\/(?:page|mode|search)\/[^?#]+)?\/?(?:[?#]|$)/;

function values(field) {
  return [...new Set([field].flat().filter(value => typeof value === 'string').map(cleanText).filter(Boolean))];
}

function creator(credit) {
  const suffix = credit.match(/,\s*(ill(?:ustrator)?|ed(?:itor)?|tr(?:anslator)?)\.?$/i);
  const role = suffix ? { i: 'Illustrator', e: 'Editor', t: 'Translator' }[suffix[1][0].toLowerCase()] : 'Author';
  const name = credit.slice(0, suffix?.index).replace(/,\s*\d{4}\s*[-–]\s*\d{0,4}$/, '');
  const parts = name.split(', ');
  return { name: parts.length === 2 ? parts.reverse().join(' ') : name, role };
}

function addIsbns(details, field) {
  // A scan can list several bindings. Only use an unambiguous edition for matching.
  const editions = new Map();
  for (const value of values(field)) {
    const isbn = value.replace(/\s*\(.*$/, '').replace(/[\s-]/g, '').toUpperCase();
    const ten = /^\d{9}[\dX]$/.test(isbn) && getISBN10CheckDigit(isbn) === isbn.at(-1);
    const thirteen = /^97[89]\d{10}$/.test(isbn) && getISBN13CheckDigit(isbn) === isbn.at(-1);
    if (!ten && !thirteen) continue;
    const key = ten ? '978' + isbn.slice(0, 9) : isbn.slice(0, 12);
    if (!editions.has(key)) editions.set(key, {});
    editions.get(key)[ten ? 'ISBN-10' : 'ISBN-13'] = isbn;
  }
  if (editions.size === 1) Object.assign(details, editions.values().next().value);
  if (editions.size > 1) details['Listed ISBNs'] = [...editions.values()].flatMap(pair => Object.values(pair));
}

function archiveDetails(metadata, id) {
  if (metadata?.identifier !== id || metadata.mediatype !== 'texts' || !metadata.title) {
    throw new Error('No matching Internet Archive book record.');
  }
  const mappings = { 'Internet Archive': [id] };
  const details = { Title: cleanText(metadata.title), Mappings: mappings };
  const contributors = [];
  for (const credit of values(metadata.creator)) {
    const { name, role } = creator(credit);
    addContributor(contributors, name, role);
  }
  if (contributors.length) details.Contributors = contributors;
  const publisher = values(metadata.publisher)[0];
  if (publisher) details.Publisher = publisher.replace(/^.+?\s+:\s+/, '');
  const date = values(metadata.date)[0] || values(metadata.year)[0];
  if (date) details['Publication date'] = date;
  const language = values(metadata.language)[0];
  if (language) {
    details.Language = /^[a-z]{2,3}$/i.test(language)
      ? new Intl.DisplayNames(['en'], { type: 'language' }).of(language) : language;
  }

  // imagecount includes covers, blanks and inserts. Use the catalog pagination only.
  const description = values(metadata.description);
  const pagination = description[0]?.match(/^(?:[ivxlcdm]+,\s*)?(\d+) (?:p\.|pages\b)/i);
  if (pagination) {
    details.Pagination = description.shift();
    if (!/\d+\s+(?:p\.|pages\b)/i.test(details.Pagination.slice(pagination[0].length))) {
      details.Pages = Number(pagination[1]);
    }
  }
  if (description.length) {
    const text = description.join('\n\n');
    details.Description = /<\w+|&\w+;/.test(text)
      ? getFormattedText(new DOMParser().parseFromString(description.join('<br><br>'), 'text/html').body)
      : text;
  }

  addIsbns(details, metadata.isbn);
  for (const [key, label, pattern] of [
    ['openlibrary_edition', 'Open Library Edition', /^OL\d+M$/],
    ['openlibrary_work', 'Open Library Work', /^OL\d+W$/],
    ['lccn', 'LCCN', /^[\w-]+$/],
    ['oclc-id', 'OCLC/WorldCat', /^\d+$/]
  ]) {
    for (const value of values(metadata[key])) if (pattern.test(value)) addMapping(mappings, label, value);
  }
  for (const urn of values(metadata['external-identifier'])) {
    const record = urn.match(/^urn:oclc:record:(\d+)$/);
    if (record) addMapping(mappings, 'OCLC/WorldCat', record[1]);
  }
  return details;
}

export class internetArchiveScraper extends Extractor {
  get _name() { return 'Internet Archive Extractor'; }
  _sitePatterns = [itemUrl];
  needsReload = false;

  normalizeUrl(url) {
    const match = url.match(itemUrl);
    return match ? 'https://archive.org/details/' + match[1] : super.normalizeUrl(url);
  }

  async getDetails(root = document, url = window.location.href) {
    const id = url.match(itemUrl)[1];
    let metadata = parseJson(root.querySelector('input.js-ia-metadata')?.value)?.metadata;
    if (metadata?.identifier !== id) {
      const response = await fetch('https://archive.org/metadata/' + id);
      if (!response.ok) throw new Error('Internet Archive metadata unavailable.');
      metadata = (await response.json()).metadata;
    }
    const details = archiveDetails(metadata, id);
    const cover = 'https://archive.org/services/img/' + id;
    const large = await getCoverData(cover + '/full/pct:300/0/default.jpg');
    return Object.assign(details, large.imgScore ? large : await getCoverData(cover));
  }
}
