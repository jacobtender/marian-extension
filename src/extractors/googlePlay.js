import { Extractor } from './AbstractExtractor.js';
import { googlePlayListing } from '../shared/bookStores.js';
import { bookSchema, parseJson, storeDetails } from '../shared/storeDetails.js';

function playProduct(root, { id, audio }) {
  // Play embeds the product details as JSON inside a callback. Parse only its
  // data argument and verify the active volume before using positional fields.
  for (const script of root.querySelectorAll('script:not([src])')) {
    const text = script.textContent;
    if (!text.includes('AF_initDataCallback(') || !text.includes(id)) continue;
    const data = text.match(/\bdata:\s*(\[.*\])\s*,\s*sideChannel:/s)?.[1];
    const listing = parseJson(data)?.[1]?.[0];
    const product = listing?.[audio ? 4 : 8];
    if (listing?.[12]?.[0]?.[0] === id && product?.[0]?.[0]) return product;
  }
  return [];
}

function playAttributes(root, listing, book) {
  const product = playProduct(root, listing);
  const audio = listing.audio;
  const info = product[audio ? 13 : 12];
  const rows = product[audio ? 18 : 16]?.[0];
  const field = label => {
    if (!Array.isArray(rows)) return;
    return rows.find(row => row?.[0] === label)?.[1]?.[0]?.[0]?.[1];
  };
  const example = [book.workExample].flat().find(item => item?.['@type'] === book['@type']);
  const image = root.querySelector('meta[property="og:image"]')?.content;
  const authors = product[4]?.[0];
  const genres = product[26]?.[0];
  return {
    title: book.name || product[0]?.[0],
    author: book.author || (Array.isArray(authors) && authors.map(author => author?.[0])),
    genres: book.genre || (Array.isArray(genres) && genres.map(genre => genre?.[0]).filter(Boolean)),
    // For ebooks, workExample.isbn can be the print ISBN. The details panel
    // carries the digital edition's own ISBN, including on localized pages.
    isbn: field('ISBN') || (audio ? example?.isbn : undefined),
    date: example?.datePublished || info?.[1],
    publisher: field('Publisher') || info?.[6],
    language: info?.[5] || field('Language'),
    pages: !audio && product[13]?.[0],
    narrator: audio && (example?.readBy || field('Narrator') || product[14]?.[0]?.replace?.(/^Narrated by /, '')),
    duration: example?.duration || product[15]?.[1],
    description: product[6]?.[0]?.[1] || book.description,
    descriptionElement: root.querySelector('[data-g-id="description"]'),
    image: image?.replace(/\?fife$/, '?fife=w1600-h2400').replace(/^(https:\/\/play-lh\.googleusercontent\.com\/[^=]+)(?:=.*)?$/, '$1=s1600'),
    fallback: image
  };
}

class googlePlayScraper extends Extractor {
  get _name() { return 'Google Play Extractor'; }
  needsReload = false;
  isSupported(url) { return Boolean(googlePlayListing(url)); }
  normalizeUrl(url) { return googlePlayListing(url)?.url ?? super.normalizeUrl(url); }

  async getDetails(root = document, url = window.location.href) {
    const listing = googlePlayListing(url);
    const book = bookSchema(root, listing);
    const source = listing.audio ? 'Google Play Audiobooks' : 'Google Books';
    return storeDetails(listing, source, playAttributes(root, listing, book));
  }
}

export { googlePlayScraper };
