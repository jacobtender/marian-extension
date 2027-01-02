import { Extractor } from './AbstractExtractor.js';
import { indigo } from '../shared/bookStores.js';
import { englishDate, parseJson, storeDetails } from '../shared/storeDetails.js';

const roles = { A01: 'Author', A12: 'Illustrator', B01: 'Editor', B06: 'Translator', E07: 'Narrator' };

export class indigoScraper extends Extractor {
  get _name() { return 'Indigo Extractor'; }
  _sitePatterns = [indigo];

  normalizeUrl(url) { return super.normalizeUrl(url, ['variant']); }

  async getDetails(root = document, url = window.location.href) {
    const requested = new URL(url).searchParams.get('variant');
    const variant = parseJson(root.querySelector('script[data-selected-variant]')?.textContent);
    const fields = {};
    for (const row of root.querySelectorAll('.product-details__content-text li')) {
      const [key, value] = row.textContent.split(':');
      fields[key.trim()] = value?.trim();
    }
    const isbn = fields.ISBN?.replace(/[\s-]/g, '') || variant?.sku;
    if (!/^97[89]\d{10}$/.test(isbn) || (requested && String(variant?.id) !== requested)
        || (variant?.sku && variant.sku !== isbn)) throw new Error('No matching Indigo book edition.');
    const contributors = Array.from(root.querySelectorAll('[data-pdp-contributors="top"] [data-contributor-name]'), el => ({
      name: el.dataset.contributorName,
      role: roles[el.closest('[data-contributor-role-id]')?.dataset.contributorRoleId] || 'Contributor'
    }));
    const image = variant?.featured_image?.src || root.querySelector('meta[property="og:image"]')?.content;
    return storeDetails({ url: this.normalizeUrl(url), id: variant?.id?.toString() }, 'Indigo', {
      title: root.querySelector('h1.product__title')?.textContent, isbn, format: variant?.title,
      contributors, date: englishDate(fields['Published date']), language: fields.Language,
      publisher: fields.Publisher, pages: fields['No. of Pages'],
      descriptionElement: root.querySelector('.js-overview-body'),
      image: image && new URL(image, url).href.replace(/^http:/, 'https:')
    });
  }
}
