import { Extractor } from './AbstractExtractor.js';
import { harperCollins } from '../shared/bookStores.js';
import { englishDate, parseJson, storeDetails } from '../shared/storeDetails.js';
import { cleanText } from '../shared/utils.js';

// The product details tab can be collapsed. Read the rendered labels even when hidden.
function productFields(root) {
  const fields = {};
  for (const el of root.querySelectorAll('li, p, div, span')) {
    if (el.childElementCount > 3) continue;
    const text = cleanText(el.textContent);
    if (text.length > 120 || text.includes('<%')) continue;
    const match = text.match(/^(ISBN|ISBN 10|Imprint|On Sale|Pages):\s*(.+)$/i);
    if (match) fields[match[1].toLowerCase()] = match[2];
  }
  return fields;
}

function productSchema(root) {
  for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
    const data = parseJson(script.textContent);
    for (const item of [data?.['@graph'] ?? data].flat()) {
      if (['Book', 'Product', 'ProductGroup'].includes(item?.['@type'])) return item;
    }
  }
  return {};
}

export class harperCollinsScraper extends Extractor {
  get _name() { return 'HarperCollins Extractor'; }
  _sitePatterns = [harperCollins];
  needsReload = false;

  normalizeUrl(url) { return super.normalizeUrl(url, ['variant']); }

  async getDetails(root = document, url = window.location.href) {
    const product = productSchema(root);
    const panel = root.querySelector('main') || root;
    const fields = productFields(panel);
    const requested = new URL(url).searchParams.get('variant');
    const variants = [product.hasVariant || product.offers].flat().filter(Boolean);
    const option = Array.from(panel.querySelectorAll('select option:checked')).find(el =>
      /paperback|hardcover|ebook|audio|board book|large print/i.test(el.textContent));
    const selected = /^\d{10,}$/.test(option?.value) ? option.value : undefined;
    const variant = requested || selected;
    const match = variant && variants.find(item => {
      const query = item.url?.split('?')[1];
      return query && new URLSearchParams(query).get('variant') === variant;
    });
    const sku = match?.gtin13 || match?.sku;
    const fallback = !variant && (product.isbn || product.gtin13 || product.sku);
    const isbn = String(fields.isbn || sku || fallback).replace(/[\s-]/g, '');
    if (!/^97[89]\d{10}$/.test(isbn) || (sku && String(sku) !== isbn)
        || (requested && selected && selected !== requested && selected !== isbn)) {
      throw new Error('No matching HarperCollins edition. Wait for the product details to load.');
    }
    const authors = Array.from(panel.querySelectorAll('a[href*="/blogs/authors/"]'),
      link => cleanText(link.textContent)).filter(Boolean);
    const date = fields['on sale'];
    const cover = [match?.image || product.image].flat()[0];
    const image = panel.querySelector('img[src*="' + isbn + '"]')?.src
      || (typeof cover === 'string' ? cover : cover?.url)
      || root.querySelector('meta[property="og:image"]')?.content;
    const listing = new URL(url);
    if (variant && variant !== isbn) listing.searchParams.set('variant', variant);
    return storeDetails({ url: this.normalizeUrl(listing.href) }, null, {
      title: panel.querySelector('h1')?.textContent || product.name, isbn, isbn10: fields['isbn 10'],
      author: product.author || authors, publisher: fields.imprint || 'HarperCollins',
      date: englishDate(date) || date, pages: fields.pages?.replaceAll(',', ''),
      format: option?.textContent.trim() || match?.bookFormat?.split('/').pop(),
      description: product.description || root.querySelector('meta[name="description"]')?.content,
      image: image && new URL(image, url).href
    });
  }
}
