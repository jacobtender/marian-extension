import { Extractor } from './AbstractExtractor.js';
import { macmillan } from '../shared/bookStores.js';
import { storeDetails } from '../shared/storeDetails.js';
import { cleanText } from '../shared/utils.js';

function credits(byline) {
  const contributors = [];
  for (const credit of byline.split(';')) {
    const match = credit.trim().match(/^(Authors?:|read by|illustrated by|translated by|edited by)\s*(.+)$/i);
    if (!match) continue;
    const role = { read: 'Narrator', illustrated: 'Illustrator', translated: 'Translator', edited: 'Editor' }
      [match[1].toLowerCase().split(' ')[0]] || 'Author';
    contributors.push({ name: match[2], role });
  }
  return contributors;
}

function editionFormat(root, lines, isbn) {
  const options = Array.from(root.querySelectorAll('select option'));
  const matching = options.find(option => option.value.includes(isbn));
  const selected = matching || options.find(option => option.selected
    && !/97[89]\d{10}/.test(option.value) && /paperback|hardcover|ebook|audio/i.test(option.textContent));
  if (selected) return cleanText(selected.textContent);

  // Single-format titles display the binding as text immediately before “Format”.
  for (const [index, line] of lines.entries()) {
    const value = line === 'Format' ? lines[index - 1] : line.match(/^Format:\s*(.+)$/i)?.[1];
    if (value && /^(?:(?:Trade|Mass Market|Large Print) )?(?:Paperback|Hardcover|Hardback|Board Book|e-?book|Digital Audio|Audio CD|Audiobook)$/i.test(value)) {
      return value;
    }
  }
}

export class macmillanScraper extends Extractor {
  get _name() { return 'Macmillan US Extractor'; }
  _sitePatterns = [macmillan];

  async getDetails(root = document, url = window.location.href) {
    const isbn = url.match(macmillan)[1];
    const lines = root.body.innerText.split(/\n+/).map(cleanText).filter(Boolean);
    const field = label => {
      const i = lines.findIndex(line => line === label || line.startsWith(label + ':'));
      return i < 0 ? undefined : lines[i].slice(label.length).replace(/^:\s*/, '') || lines[i + 1];
    };
    if (field('ISBN')?.replace(/[\s-]/g, '') !== isbn) throw new Error('No matching Macmillan edition.');
    const publisher = field('Imprint Publisher');
    const date = field('On Sale')?.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$3-$1-$2');
    const start = lines.lastIndexOf('Book Details');
    const end = lines.indexOf('Imprint Publisher', start);
    const byline = lines.find(line => /^Authors?:/i.test(line)) || '';
    return storeDetails({ url: this.normalizeUrl(url) }, null, {
      title: root.querySelector('h1')?.textContent, isbn, publisher, date,
      format: editionFormat(root, lines, isbn) || (publisher === 'Macmillan Audio' ? 'Audiobook' : undefined),
      contributors: credits(byline), pages: parseInt(field('Page Count')?.replaceAll(',', '')),
      descriptionText: start >= 0 && end > start ? lines.slice(start + 1, end).join('\n\n') : undefined,
      image: 'https://mpd-biblio-covers.imgix.net/' + isbn + '.jpg',
      fallback: root.querySelector('meta[property="og:image"]')?.content
    });
  }
}
