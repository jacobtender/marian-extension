import { Extractor } from "./AbstractExtractor.js";
import { logMarian, getFormattedText, getCoverData, addContributor, normalizeReadingFormat, delay } from '../shared/utils.js';

class barnesAndNobleScraper extends Extractor {
  get _name() { return "Barnes & Noble Extractor"; }
  needsReload = false;
  _sitePatterns = [
    /https:\/\/(?:www\.)?barnesandnoble\.com\/.+\/(\d+)/
  ];

  async getDetails() {
    logMarian('Extracting Barnes & Noble details');
    const details = await readExpanded('#accordion-toggle-product-details', getProductDetails);
    details.Title = (document.querySelector('h1.product__title') || document.querySelector('h1'))?.textContent.trim();
    details['Edition Format'] = document.querySelector(
      '.product__prices > :first-child, .otherAvailFormats .selected-format-chiclet p span'
    )?.textContent.trim();
    details['Reading Format'] = normalizeReadingFormat(details['Edition Format']);
    details.Contributors = getContributors();
    details.Description = await readExpanded('#accordion-toggle-overview', getBookDescription);
    getAudioBookTimes(details);

    // The gallery uses cropped thumbnails. The sharing image is the full-size cover.
    const cover = document.querySelector('#pdpMainImage')?.src
      || document.querySelector('meta[property="og:image"]')?.content
      || document.querySelector('.product__image img')?.src;
    return { ...details, ...await getCoverData(cover) };
  }
}

// The new storefront unmounts collapsed sections and truncates the overview.
async function readExpanded(selector, read) {
  const toggle = document.querySelector(selector);
  if (toggle?.getAttribute('aria-expanded') !== 'false') return read();

  toggle.click();
  try {
    for (let i = 0; i < 20 && toggle.getAttribute('aria-expanded') !== 'true'; i++) {
      await delay(25);
    }
    return await read();
  } finally {
    if (toggle.getAttribute('aria-expanded') === 'true') toggle.click();
  }
}

function getBookDescription() {
  return readExpanded('.product-description > button[aria-expanded]', () => {
    const description = document.querySelector('.product-description > div, [itemprop="description"]');
    return getFormattedText(description);
  });
}

function getContributors() {
  // Desktop and mobile repeat the same credits.
  const credits = document.querySelector('.product__contributor, #key-contributors');
  const contributors = [];
  for (const link of credits?.querySelectorAll('a') ?? []) {
    const text = link.textContent.trim();
    const role = text.match(/\(([^()]+)\)$/)?.[1];
    const narrator = link.closest('#key-contributors p') ||
      /^Narrated by:/i.test(link.closest('div')?.textContent.trim());
    const name = role ? text.slice(0, -role.length - 2).trim() : text;
    if (!name) continue;
    if (narrator || role === 'Read by') addContributor(contributors, name, 'Narrator');
    else addContributor(contributors, name, role === 'Artist' ? 'Illustrator' : role || 'Author');
  }
  return contributors;
}

function getProductDetails() {
  const details = {};
  const rows = document.querySelectorAll('#accordion-content-product-details table tr, #ProductDetailsTab table tr');
  for (const row of rows) {
    const [label, cell] = row.cells;
    const value = cell?.textContent.trim();
    if (!value) continue;
    switch (label.textContent.trim().replace(/:$/, '').toLowerCase()) {
      case 'isbn-13': details['ISBN-13'] = value; break;
      case 'isbn-10': details['ISBN-10'] = value; break;
      case 'publisher': details.Publisher = value; break;
      case 'publication date': details['Publication date'] = value; break;
      case 'series': {
        const place = value.match(/#(\d+)/);
        if (place) details['Series Place'] = place[1];
        details.Series = cell.querySelector('a')?.textContent.trim() || value.replace(/,?\s*#\d+$/, '');
        break;
      }
      case 'page count':
      case 'pages':
        details.Pages = value.replace(/\s+pages?$/i, '').replaceAll(',', '');
        break;
      case 'edition description': details['Edition Information'] = value; break;
      case 'language': details.Language = value; break;
    }
  }
  return details;
}

function getAudioBookTimes(details) {
  const duration = Array.from(document.querySelectorAll('.unabridged-time, .product__contributor > div'))
    .find(el => el.textContent.includes('—'));
  if (!duration) return;
  const [edition, time] = duration.textContent.split('—').map(part => part.trim());
  details['Edition Information'] = edition;
  details['Listening Length'] = time.split(/,\s*/);
}

export { barnesAndNobleScraper };
