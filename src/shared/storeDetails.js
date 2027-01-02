import { storeListing } from './bookStores.js';
import { getISBN13CheckDigit } from './isbn.js';
import { addContributor, cleanText, getCoverData, getFormattedText } from './utils.js';

export function parseJson(text) {
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

export function bookSchema(root, listing) {
  for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
    const data = parseJson(script.textContent);
    for (const book of [data?.['@graph'] ?? data].flat()) {
      if (book?.['@type'] !== (listing.audio ? 'Audiobook' : 'Book')) continue;
      if (book.url && storeListing(book.url)?.url !== listing.url) continue;
      return book;
    }
  }
  return {};
}

export function decode(value) {
  if (!value.includes('&')) return value;
  const textarea = document.createElement('textarea');
  textarea.innerHTML = value;
  return textarea.value;
}

function names(value) {
  return [value].flat().map(person => typeof person === 'string' ? person : person?.name).filter(Boolean);
}

function languageName(language) {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(language.split('-')[0]);
  } catch { return language; }
}

export async function storeDetails(listing, source, item) {
  if (!item.title) throw new Error('Could not find metadata for this edition.');
  const details = {
    Title: cleanText(decode(item.title)),
    Mappings: { [source]: [listing.id] },
    storeUrl: listing.url,
    'Reading Format': listing.audio ? 'Audiobook' : 'Ebook',
    'Edition Format': listing.audio ? 'Digital Audiobook' : 'Ebook'
  };
  const contributors = [];
  for (const name of names(item.author)) addContributor(contributors, cleanText(decode(name)), 'Author');
  if (listing.audio) {
    for (const name of names(item.narrator)) addContributor(contributors, cleanText(decode(name)), 'Narrator');
    const time = item.duration?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)(?:\.\d+)?S)?$/);
    if (time) {
      details['Listening Length'] = ['Hours', 'Minutes', 'Seconds']
        .map((unit, i) => time[i + 1] && Number(time[i + 1]) + ' ' + unit).filter(Boolean);
    }
  } else if (Number(item.pages) > 0) details.Pages = Number(item.pages);
  if (contributors.length) details.Contributors = contributors;
  const isbn = String(item.isbn || '').replace(/[\s-]/g, '');
  if (/^97[89]\d{10}$/.test(isbn) && getISBN13CheckDigit(isbn) === isbn.at(-1)) details['ISBN-13'] = isbn;
  const publisher = names(item.publisher)[0];
  if (publisher) details.Publisher = cleanText(decode(publisher));
  if (item.date) details['Publication date'] = item.date.split('T')[0];
  if (item.language) details.Language = languageName(item.language);
  const genres = names(item.genres);
  if (genres.length) details.Genres = genres.map(decode);
  if (item.description) {
    const description = new DOMParser().parseFromString(item.description, 'text/html');
    details.Description = getFormattedText(description.body);
  } else if (item.descriptionElement) {
    details.Description = getFormattedText(item.descriptionElement);
  }
  if (item.image) {
    const cover = await getCoverData(item.image);
    Object.assign(details, !cover.imgScore && item.fallback ? await getCoverData(item.fallback) : cover);
  }
  return details;
}
