import { Extractor } from './AbstractExtractor.js';
import { storytel } from '../shared/bookStores.js';
import { bookSchema, storeDetails } from '../shared/storeDetails.js';

export class storytelScraper extends Extractor {
  get _name() { return 'Storytel Extractor'; }
  _sitePatterns = [storytel];
  needsReload = false;

  async getDetails(root = document, url = window.location.href) {
    const listing = { url: this.normalizeUrl(url), id: url.match(storytel)[1] };
    const book = bookSchema(root, listing, true);
    // The graph also lists other translations and releases under a work-level URN.
    const editions = [book.workExample].flat().filter(example =>
      example?.['@type'] === 'Audiobook' || example?.bookFormat?.endsWith('EBook'));
    if (!editions.length) throw new Error('No Storytel edition found.');
    const options = await Promise.all(editions.map(example => storeDetails({
      ...listing, audio: example['@type'] === 'Audiobook'
    }, 'Storytel', {
      title: book.name, author: book.author, narrator: example.readBy,
      isbn: example.isbn, date: example.datePublished, duration: example.duration,
      publisher: example.publisher || book.publisher, language: example.inLanguage || book.inLanguage,
      pages: example.numberOfPages, genres: book.genre, description: book.description,
      // A shared cover may be keyed to the other format's ISBN.
      image: example.image || (editions.length === 1 || book.image?.includes(example.isbn) ? book.image : undefined)
    })));
    return options.length === 1 ? options[0] : { Title: options[0].Title, formatOptions: options };
  }
}
