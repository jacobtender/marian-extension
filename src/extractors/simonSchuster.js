import { Extractor } from './AbstractExtractor.js';
import { simonSchuster } from '../shared/bookStores.js';
import { englishDate, storeDetails } from '../shared/storeDetails.js';

const roles = {
  'by': 'Author', 'edited by': 'Editor', 'illustrated by': 'Illustrator',
  'read by': 'Narrator', 'translated by': 'Translator', 'introduction by': 'Introduction',
  'foreword by': 'Foreword', 'afterword by': 'Afterword'
};

function credits(lines) {
  const contributors = [];
  for (const part of lines.join(' / ').split(/\s+\/\s+/)) {
    const match = part.trim().match(/^([a-z ]*by)\s+(.+)$/i);
    if (!match) continue;
    const role = roles[match[1].toLowerCase()] || 'Contributor';
    for (const name of match[2].split(/,\s+(?:and )?| and /)) {
      contributors.push({ name: name.trim(), role });
    }
  }
  return contributors;
}

export class simonSchusterScraper extends Extractor {
  get _name() { return 'Simon & Schuster Extractor'; }
  _sitePatterns = [simonSchuster];

  async getDetails(root = document, url = window.location.href) {
    const isbn = url.match(simonSchuster)[1];
    const title = root.querySelector('h1')?.textContent.trim();
    // Start at the title to skip the audio preview and its separate narrator credits.
    const lines = root.body.innerText.split(/\n+/).map(line => line.trim()).filter(Boolean);
    const end = lines.findIndex((line, i) => /^Product Details$/i.test(line)
      && lines.slice(i, i + 12).some(field => /ISBN-?13:/i.test(field)));
    const start = lines.lastIndexOf(title, end);
    const fields = lines.slice(end, end + 12).join(' ');
    const printed = fields.match(/ISBN-?13:\s*([\d-]+)/i)?.[1].replaceAll('-', '');
    if (start < 0 || end < 0 || printed !== isbn) throw new Error('No matching Simon & Schuster edition.');
    const header = lines.slice(start + 1, end);
    const formatIndex = header.findIndex(line =>
      /^(?:(?:Trade|Mass Market|Large Print) )?(?:Paperback|Hardcover|Board Book|eBook|(?:Unabridged |Abridged )?Audio (?:Download|CD))$/i.test(line));
    const byline = header.slice(0, formatIndex < 0 ? 5 : formatIndex);
    const firstCredit = byline.findIndex(line => /^(?:(?:Edited|Illustrated|Written|Read) )?By\b/i.test(line));
    const publisher = fields.match(/Publisher:\s*(.*?)\s*\(([^)]+)\)/i);
    const about = header.findIndex(line => /^About the (Book|Audiobook)$/i.test(line));
    const description = header.slice(about + 1);
    const nextSection = description.findIndex(line => /^(?:About the (?:Author|Reader)s?|Excerpt|Rave and Reviews)$/i.test(line));
    const length = fields.match(/Length:\s*([\d,]+) pages/i);
    const runtime = fields.match(/Runtime:\s*(\d+) hours?(?:\s+(?:and )?(\d+) minutes?)?/i);
    return storeDetails({ url: this.normalizeUrl(url) }, null, {
      title, isbn, format: header[formatIndex], publisher: publisher?.[1], date: englishDate(publisher?.[2]),
      contributors: firstCredit < 0 ? [] : credits(byline.slice(firstCredit)),
      pages: length?.[1].replaceAll(',', ''),
      duration: runtime && 'PT' + runtime[1] + 'H' + (runtime[2] || 0) + 'M',
      descriptionText: about >= 0
        ? description.slice(0, nextSection < 0 ? undefined : nextSection).join('\n\n')
        : root.querySelector('meta[name="description"]')?.content,
      image: root.querySelector('meta[property="og:image"]')?.content
    });
  }
}
