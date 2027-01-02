import { Extractor } from './AbstractExtractor.js';
import { booktopia } from '../shared/bookStores.js';
import { parseJson, storeDetails } from '../shared/storeDetails.js';

export class booktopiaScraper extends Extractor {
  get _name() { return 'Booktopia Extractor'; }
  _sitePatterns = [booktopia];

  async getDetails(root = document, url = window.location.href) {
    const product = parseJson(root.querySelector('#__NEXT_DATA__')?.textContent)?.props?.pageProps?.product;
    const [, type, code] = url.match(booktopia);
    const isbn = /^97[89]/.test(code) ? code : undefined;
    if (String(product?.code) !== code) throw new Error('Booktopia edition has changed.');
    const time = product.productLength?.match?.(/^(\d+):(\d\d):(\d\d)$/);
    const image = product.imageUrl?.startsWith('https://cdn.kobo.com/')
      ? product.imageUrl.replace('/300/300/', '/1600/1600/') : product.imageUrl;
    return storeDetails({ url: this.normalizeUrl(url), id: code }, isbn ? null : 'Booktopia', {
      readingFormat: type === 'ebook' ? 'Ebook' : undefined,
      duration: time && 'PT' + time[1] + 'H' + time[2] + 'M' + time[3] + 'S',
      title: product.displayName, format: product.bindingFormat, isbn, isbn10: product.isbn10,
      contributors: product.contributors?.map(({ name, role }) => ({
        name, role: role === 'Narrated by' ? 'Narrator' : role
      })),
      publisher: product.publisher, date: product.publicationDate,
      pages: product.numberOfPages, language: product.language, description: product.description,
      image, fallback: image !== product.imageUrl ? product.imageUrl : undefined,
      series: product.seriesTitle, volume: product.volumeNumber
    });
  }
}
