import { Extractor } from './AbstractExtractor.js';
import { penguinUK } from '../shared/bookStores.js';
import { parseJson, storeDetails } from '../shared/storeDetails.js';

export class penguinUKScraper extends Extractor {
  get _name() { return 'Penguin UK Extractor'; }
  _sitePatterns = [penguinUK];

  async getDetails(root = document, url = window.location.href) {
    const page = parseJson(root.querySelector('#__NEXT_DATA__')?.textContent)?.props?.pageProps;
    // The canonical link and representativeIsbn can point to a different format.
    const isbn = url.match(penguinUK)[1];
    if (String(page?.isbn) !== isbn) throw new Error('Penguin UK edition has changed.');
    const data = page.titleData;
    return storeDetails({ url: this.normalizeUrl(url) }, null, {
      title: page.title, isbn, isbn10: data?.isbn10, format: page.currentFormat,
      contributors: page.authors?.map(({ name, role }) => ({ name, role: role === 'Read by' ? 'Narrator' : role })),
      publisher: page.imprint, date: page.publishDate, image: page.imageURL,
      description: page.summary, series: page.series?.name,
      pages: data?.totalPages || parseInt(page.length?.match(/^(\d+) pages/i)?.[1]),
      duration: Number(data?.audioLength) > 0 ? 'PT' + data.audioLength + 'M' : undefined
    });
  }
}
