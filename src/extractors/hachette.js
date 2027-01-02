import { Extractor } from './AbstractExtractor.js';
import { hachette } from '../shared/bookStores.js';
import { parseJson, storeDetails } from '../shared/storeDetails.js';
import { cleanText } from '../shared/utils.js';

const roles = {
  'by': 'Author', 'read by': 'Narrator', 'illustrated by': 'Illustrator',
  'translated by': 'Translator', 'edited by': 'Editor', 'foreword by': 'Foreword'
};

export class hachetteScraper extends Extractor {
  get _name() { return 'Hachette Book Group Extractor'; }
  _sitePatterns = [hachette];
  needsReload = false;

  async getDetails(root = document, url = window.location.href) {
    const isbn = url.match(hachette)[1];
    const book = parseJson(root.querySelector('#hachetteJsonLinkingData')?.textContent);
    if (String(book?.isbn) !== isbn) throw new Error('No matching Hachette edition.');
    // JSON-LD can label ebooks as paperbacks and credit the reader as a coauthor.
    const selected = cleanText(root.querySelector('.title-formats__button .title-format-item')?.textContent);
    const contributors = Array.from(root.querySelectorAll('.product-details__contributor-link'), link => {
      const prefix = cleanText(link.parentElement.firstChild?.textContent).toLowerCase();
      return { name: link.textContent, role: roles[prefix] || 'Contributor' };
    });
    const publisher = Array.from(root.querySelectorAll('dt')).find(dt => dt.textContent.trim() === 'Publisher');
    const cover = [book.image].flat()[0];
    const format = selected || book.bookFormat?.split('/').pop()?.replace('AudiobookFormat', 'Audiobook');
    return storeDetails({ url: this.normalizeUrl(url) }, null, {
      title: book.name, isbn, format: /^ebook$/i.test(format) ? 'Ebook' : format,
      contributors, author: contributors.length ? undefined : book.author,
      publisher: publisher?.nextElementSibling?.textContent.trim() || book.brand || book.publisher,
      date: book.datePublished, pages: book.numberOfPages, genres: book.genre,
      description: book.description, language: book.inLanguage, duration: book.duration,
      image: cover?.replace(/\?w=\d+$/, ''), fallback: cover
    });
  }
}
