import { Extractor } from './AbstractExtractor.js';
import { getCoverData, addContributor, cleanText, normalizeReadingFormat, collectObject, getFormattedText } from '../shared/utils.js';
import { editionsPattern, editionsUrl, readEditions } from '../shared/goodreadsEditions.js';

class goodreadsScraper extends Extractor {
  get _name() { return "GoodReads Extractor"; }
  needsReload = false;
  _sitePatterns = [
    editionsPattern,
    /https:\/\/www\.goodreads\.[a-z.]+\/(?:\w+\/)?book\/show\/\d+(-[a-zA-Z0-9-]+)?/,
  ];

  normalizeUrl(url) {
    return editionsPattern.test(url) ? editionsUrl(url).split("#")[0] : super.normalizeUrl(url);
  }

  async getDetails() {
    if (editionsPattern.test(location.href)) {
      return { goodreadsEditions: readEditions(document) };
    }

    const imgEl = document.querySelector('.BookCover__image img');
    const imgUrl = imgEl?.src;
    const coverData = !imgUrl || imgUrl.includes("no-cover.png") ? null : getCoverData(imgUrl);

    const bookDetails = {};

    const sourceId = getGoodreadsBookIdFromUrl(window.location.href);
    if (!sourceId) throw new Error("Missing goodreads id");
    bookDetails["Mappings"] = { "Goodreads": [sourceId] };

    bookDetails["Title"] = cleanText(document.querySelector('[data-testid="bookTitle"]')?.innerText);

    const apollo = parseScript(document.querySelector('#__NEXT_DATA__'))?.props?.pageProps?.apolloState;
    const book = findBook(apollo, sourceId);
    if (book) getBookDetails(apollo, book, bookDetails);
    if (!book?.details || !bookDetails.Contributors || !bookDetails.Title) {
      const fallback = getPageDetails();
      for (const [key, value] of Object.entries(fallback)) {
        if (!bookDetails[key]) bookDetails[key] = value;
      }
    }

    const genres = Array.from(document.querySelectorAll('[data-testid="genresList"] a[href*="/genres/"]'),
      link => cleanText(link.textContent)).filter(Boolean);
    if (genres.length) bookDetails.Genres = [...new Set(genres)];

    const descriptionEl = document.querySelector('[data-testid="contentContainer"] .Formatted');
    bookDetails["Description"] = descriptionEl ? getFormattedText(descriptionEl) : null;

    bookDetails['Reading Format'] = normalizeReadingFormat(bookDetails["Edition Format"]);

    if (bookDetails["Edition Format"]?.toLowerCase() === "kindle edition") bookDetails["Edition Format"] = "Kindle";
    if (bookDetails["Edition Format"]?.toLowerCase() === "audible audio") bookDetails["Edition Format"] = "Audible";

    return collectObject([
      coverData,
      bookDetails,
    ]);
  }
}

/**
 * Extracts the Goodreads book ID from a Goodreads book URL.
 */
function getGoodreadsBookIdFromUrl(url) {
  return new URL(url).pathname.match(/\/book\/show\/(\d+)/i)?.[1];
}

function parseScript(script) {
  if (!script) return;
  try {
    return JSON.parse(script.textContent);
  } catch {
    // An incomplete script should not prevent extraction from the page.
    return undefined;
  }
}

function findBook(apollo, id) {
  if (!apollo) return;
  const query = apollo.ROOT_QUERY ?? {};
  const key = Object.keys(query).find(k => k.startsWith('getBookByLegacyId'));
  const book = apollo[query[key]?.__ref];
  if (book && (book.legacyId == null || String(book.legacyId) === id)) return book;

  // The query can be absent even when its result remains in the normalized cache.
  // Match the edition explicitly so we never pick a recommendation.
  return Object.values(apollo).find(item =>
    item?.__typename === 'Book' && String(item.legacyId) === id
  );
}

function getPageDetails() {
  const details = {};
  const book = Array.from(document.querySelectorAll('script[type="application/ld+json"]'), parseScript)
    .find(item => item?.['@type'] === 'Book') ?? {};
  const format = cleanText(document.querySelector('[data-testid="pagesFormat"]')?.textContent);
  const pages = format.match(/^([\d,]+) pages?(?:, |$)/i);
  const pageCount = book.numberOfPages || (pages && Number(pages[1].replaceAll(',', '')));
  if (pageCount > 0) details.Pages = pageCount;
  if (book.name) details.Title = book.name;
  details['Edition Format'] = (pages ? format.slice(pages[0].length) : format) || book.bookFormat;
  if (book.inLanguage) details.Language = book.inLanguage;
  const isbn = String(book.isbn ?? '').replace(/[-\s]/g, '');
  if (/^\d{13}$/.test(isbn)) details['ISBN-13'] = isbn;
  if (/^\d{9}[\dX]$/i.test(isbn)) details['ISBN-10'] = isbn;

  const contributors = [];
  for (const link of document.querySelectorAll('.BookPageMetadataSection__contributor .ContributorLink')) {
    const name = cleanText(link.querySelector('.ContributorLink__name')?.textContent);
    const role = cleanText(link.querySelector('.ContributorLink__role')?.textContent).replace(/[()]/g, '');
    if (name) addContributor(contributors, name, role || 'Author');
  }
  if (!contributors.length) {
    const authors = Array.isArray(book.author) ? book.author : [book.author];
    for (const author of authors) {
      if (author?.name) addContributor(contributors, cleanText(author.name), 'Author');
    }
  }
  if (contributors.length) details.Contributors = contributors;

  const series = cleanText(document.querySelector('.BookPageTitleSection a[href*="/series/"]')?.textContent);
  if (series) {
    const [title, position] = series.split(/\s+#/);
    details.Series = title;
    if (position) details['Series Place'] = position;
  }

  const published = document.querySelector('[data-testid="publicationInfo"]')?.textContent;
  if (published?.startsWith('First published ')) {
    details['Original Publication date'] = published.slice('First published '.length);
  }
  return details;
}

function getBookDetails(apolloData, bookData, bookDetails) {
  // book details
  const details = bookData?.details;
  if (details) {
    if ("asin" in details) bookDetails["ASIN"] = details.asin;
    if ("language" in details && details.language) bookDetails["Language"] = details.language.name;
    if ("isbn" in details && details.isbn) bookDetails["ISBN-10"] = details.isbn;
    if ("isbn13" in details && details.isbn13) bookDetails["ISBN-13"] = details.isbn13;
    if ("publicationTime" in details && details.publicationTime) bookDetails['Publication date'] = new Date(details.publicationTime);
    if ("publisher" in details) bookDetails['Publisher'] = details.publisher;
    if ("format" in details) bookDetails["Edition Format"] = details.format;
    if ("numPages" in details && details.numPages > 0) bookDetails["Pages"] = details.numPages;
  }

  bookDetails['Original Publication date'] = getOriginalPublicationDate(apolloData, bookData);

  // series
  const bookSeries = bookData["bookSeries"];
  if (bookSeries && bookSeries.length > 0) {
    const series = bookSeries[0];
    if ("userPosition" in series) bookDetails["Series Place"] = series.userPosition;
    const seriesRef = series.series?.__ref;
    if (seriesRef && seriesRef in apolloData) {
      const seriesData = apolloData[seriesRef];
      bookDetails['Series'] = seriesData?.title;
    }
  }

  // contributors
  let contributors = [];

  [bookData.primaryContributorEdge, ...(bookData.secondaryContributorEdges ?? [])].filter(Boolean).forEach(contributor => {
    try {
      const { name, role } = getContributor(apolloData, contributor);
      addContributor(contributors, cleanText(name), role);
    } catch (e) {
      console.error("Marian: Error fetching contributor", e, contributor);
    }
  });

  if (contributors.length) {
    bookDetails["Contributors"] = contributors;
  }
}

function getContributor(apolloData, contributorObject) {
  const role = contributorObject.role;
  const contributorRef = contributorObject.node?.__ref;
  if (!contributorRef) throw new Error("bad contributor");
  const contributor = apolloData[contributorRef];
  const name = contributor.name;

  return { name, role }
}

function getOriginalPublicationDate(apolloData, bookData) {
  const workRef = bookData?.work?.__ref;
  if (!workRef) return null;

  const workData = apolloData[workRef];
  const publicationTime = workData?.details?.publicationTime;
  return publicationTime ? new Date(publicationTime) : null;
}

export { goodreadsScraper };
