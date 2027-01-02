import { storeListing } from './bookStores.js';
import { getISBN10CheckDigit, getISBN13CheckDigit } from './isbn.js';
import { addContributor, cleanText, getCoverData, getFormattedText, normalizeReadingFormat } from './utils.js';

export function parseJson(text) {
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

export function bookSchema(root, listing, requireUrl = false) {
  for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
    const data = parseJson(script.textContent);
    for (const book of [data?.['@graph'] ?? data].flat()) {
      if (book?.['@type'] !== (listing.audio ? 'Audiobook' : 'Book')) continue;
      if ((requireUrl || book.url) && storeListing(book.url)?.url !== listing.url) continue;
      return book;
    }
  }
  return {};
}

export function decode(value) {
  if (!/&(?:#\d+|#x[\da-f]+|[a-z][\da-z]+);/i.test(value)) return value;
  const textarea = document.createElement('textarea');
  textarea.innerHTML = value;
  return textarea.value;
}

function names(value) {
  return [value].flat().map(person => typeof person === 'string' ? person : person?.name).filter(Boolean);
}

function languageName(language) {
  if (!/^[a-z]{2,3}(-|$)/i.test(language)) return language;
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(language.split('-')[0]);
  } catch { return language; }
}

export async function storeDetails(listing, source, item) {
  if (!item.title) throw new Error('Could not find metadata for this edition.');
  let format = item.format;
  if (!format && typeof listing.audio === 'boolean') format = listing.audio ? 'Digital Audiobook' : 'Ebook';
  const details = {
    Title: cleanText(decode(item.title)),
    storeUrl: listing.url
  };
  if (source && listing.id) details.Mappings = { [source]: [listing.id] };
  if (format) {
    details['Reading Format'] = item.readingFormat || normalizeReadingFormat(format);
    details['Edition Format'] = format;
  }
  if (item.series) details.Series = item.series;
  if (item.volume) details['Series Place'] = item.volume;
  const contributors = [];
  for (const name of names(item.author)) addContributor(contributors, cleanText(decode(name)), 'Author');
  for (const { name, role } of item.contributors ?? []) {
    if (name) addContributor(contributors, cleanText(decode(name)), role || 'Author');
  }
  if (details['Reading Format'] === 'Audiobook') {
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
  const short = String(item.isbn10 || '').replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{9}[\dX]$/.test(short) && getISBN10CheckDigit(short) === short.at(-1)
      && (!isbn || isbn.startsWith('978' + short.slice(0, 9)))) details['ISBN-10'] = short;
  const publisher = names(item.publisher)[0];
  if (publisher) details.Publisher = cleanText(decode(publisher));
  if (item.date) details['Publication date'] = item.date.split('T')[0];
  if (item.language) details.Language = languageName(item.language);
  const genres = names(item.genres);
  if (genres.length) details.Genres = genres.map(decode);
  if (item.descriptionText) {
    details.Description = item.descriptionText;
  } else if (item.description) {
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

// Parse dates printed as "Oct 06, 2026" without a local timezone conversion.
export function englishDate(value) {
  const match = value?.match(/([A-Za-z]+)\s+(\d{1,2}), (\d{4})/);
  if (!match) return;
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    .indexOf(match[1].slice(0, 3)) + 1;
  if (month) return [match[3], String(month).padStart(2, '0'), match[2].padStart(2, '0')].join('-');
}
