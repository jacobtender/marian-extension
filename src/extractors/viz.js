import { Extractor } from './AbstractExtractor.js';
import { viz } from '../shared/bookStores.js';
import { englishDate, storeDetails } from '../shared/storeDetails.js';

export class vizScraper extends Extractor {
  get _name() { return 'VIZ Media Extractor'; }
  _sitePatterns = [viz];

  async getDetails(root = document, url = window.location.href) {
    const [, id, digital] = url.match(viz);
    const panel = root.querySelector('.o_release-date')?.parentElement.parentElement;
    if (!panel) throw new Error('No VIZ product details found.');
    const fields = {};
    const contributors = [];
    for (const label of panel.querySelectorAll('strong')) {
      const key = label.textContent.trim();
      const value = label.parentElement.textContent.trim().slice(key.length).trim();
      fields[key] = value;
      if (/ by$/i.test(key)) {
        const role = /story and art/i.test(key) ? ['Author', 'Illustrator']
          : /art|illustrat/i.test(key) ? 'Illustrator' : /translat/i.test(key) ? 'Translator' : 'Author';
        contributors.push({ name: value, role });
      }
    }
    const title = root.querySelector('h2 a[href*="/manga-books/"]')?.parentElement.textContent.trim()
      || root.querySelector('meta[property="og:title"]')?.content.replace(/^VIZ: Read a Free Preview of /, '');
    const tab = root.querySelector('[id^="buy_"][aria-selected="true"]');
    return storeDetails({ id, url: this.normalizeUrl(url) }, 'VIZ Media', {
      title, contributors, publisher: 'VIZ Media', series: fields.Series,
      volume: title?.match(/\bVol\.\s*([\d.]+)/)?.[1], date: englishDate(fields.Release),
      format: digital ? 'Ebook' : tab?.textContent.trim(),
      isbn: fields[digital ? 'eISBN-13' : 'ISBN-13'], pages: parseInt(fields.Length),
      descriptionElement: panel.previousElementSibling?.querySelector('p'),
      image: root.querySelector('meta[property="og:image"]')?.content
    });
  }
}
