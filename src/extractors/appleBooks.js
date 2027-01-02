import { Extractor } from './AbstractExtractor.js';
import { appleBooksListing } from '../shared/bookStores.js';
import { bookSchema, decode, parseJson, storeDetails } from '../shared/storeDetails.js';

function appleAttributes(root, id) {
  const cache = parseJson(root.querySelector('#shoebox-media-api-cache-amp-books')?.textContent);
  for (const value of Object.values(cache ?? {})) {
    // The same payload can also include the other format and recommendations.
    const items = parseJson(value)?.d;
    if (!Array.isArray(items)) continue;
    const item = items.find(book => book?.id === id);
    if (item?.attributes) return item.attributes;
  }
  return {};
}

function appleBook(root, listing, book) {
  const attributes = appleAttributes(root, listing.id);
  const image = book.image || attributes.artwork?.url;
  return {
    title: book.name || attributes.name,
    author: book.author || attributes.artistName,
    genres: book.genre,
    isbn: book.isbn || attributes.isbn || (listing.audio && attributes.vendorIssuedId),
    date: book.datePublished || attributes.releaseDate,
    publisher: book.publisher || book.provider || attributes.publisher || attributes.provider,
    language: book.inLanguage || attributes.primaryLocale || attributes.audioLocale,
    pages: book.numberOfPages || attributes.pageCount,
    narrator: book.readBy || attributes.narratorNames,
    duration: book.duration,
    description: attributes.description?.standard || (book.description && decode(book.description)),
    image: image?.replace(/\/[^/]+$/, '/1600x0w.jpg'),
    fallback: book.image
  };
}

class appleBooksScraper extends Extractor {
  get _name() { return 'Apple Books Extractor'; }
  needsReload = false;
  isSupported(url) { return Boolean(appleBooksListing(url)); }
  normalizeUrl(url) { return appleBooksListing(url)?.url ?? super.normalizeUrl(url); }

  async getDetails(root = document, url = window.location.href) {
    const listing = appleBooksListing(url);
    const book = bookSchema(root, listing);
    const source = 'Apple Books';
    return storeDetails(listing, source, appleBook(root, listing, book));
  }
}

export { appleBooksScraper };
