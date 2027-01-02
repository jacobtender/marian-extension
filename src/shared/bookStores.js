// Keep the storefront and format, dropping tracking parameters and title slugs.
export function appleBooksListing(href) {
  const apple = /^https:\/\/books\.apple\.com\/([a-z]{2})\/(book|audiobook)\/(?:[^/?#]+\/)?id(\d+)\/?(?:[?#]|$)/i.exec(href);
  if (apple) {
    const [, country, type, id] = apple;
    return { store: 'Apple Books', id, audio: type.toLowerCase() === 'audiobook',
      url: `https://books.apple.com/${country}/${type}/id${id}` };
  }
}

export function googlePlayListing(href) {
  const play = /^https:\/\/play\.google\.com\/store\/(books|audiobooks)\/details(?:\/[^/?#]*)?\?/.exec(href);
  if (play) {
    const id = new URL(href).searchParams.get('id');
    if (id && /^[\w-]+$/.test(id)) {
      return { store: 'Google Play', id, audio: play[1] === 'audiobooks',
        url: `https://play.google.com/store/${play[1]}/details?id=${id}` };
    }
  }
}

// The popup uses the same page patterns as the extractors to validate external links.
export const penguinUK = /^https:\/\/www\.penguin\.co\.uk\/books\/\d+\/[^/?#]+\/(97[89]\d{10})\/?(?:[?#]|$)/;
export const storytel = /^https:\/\/www\.storytel\.com\/[a-z]{2}(?:-[a-z]{2})?\/books\/(?:[^/?#]+-)?(\d+)\/?(?:[?#]|$)/i;
export const booktopia = /^https:\/\/www\.booktopia\.com\.au\/(?:[^/?#]+\/)?(book|ebook|audiobook)\/(\d{13})\.html(?:[?#]|$)/;
export const indigo = /^https:\/\/www\.indigo\.ca\/(?:fr\/)?products\/[\w%-]+\/?(?:[?#]|$)/;
export const viz = /^https:\/\/www\.viz\.com\/manga-books\/[^/?#]+\/[^/?#]+\/product\/(\d+)(\/digital)?\/?(?:[?#]|$)/;
export const simonSchuster = /^https:\/\/www\.simonandschuster\.com\/books\/(?:[^/?#]+\/)+(97[89]\d{10})\/?(?:[?#]|$)/;

export const hachette = /^https:\/\/www\.hachettebookgroup\.com\/titles\/(?:[^/?#]+\/){1,2}(97[89]\d{10})\/?(?:[?#]|$)/;
export const macmillan = /^https:\/\/us\.macmillan\.com\/books\/(97[89]\d{10})(?:\/[^/?#]+)?\/?(?:[?#]|$)/;
export const harperCollins = /^https:\/\/www\.harpercollins\.com\/products\/[\w%-]+\/?(?:[?#]|$)/;

const stores = [
  [hachette, 'Hachette Book Group'], [macmillan, 'Macmillan US'], [harperCollins, 'HarperCollins'],
  [penguinUK, 'Penguin UK'], [storytel, 'Storytel'], [booktopia, 'Booktopia'],
  [indigo, 'Indigo'], [viz, 'VIZ Media'], [simonSchuster, 'Simon & Schuster']
];

export function storeListing(href) {
  const match = stores.find(([pattern]) => pattern.test(href));
  if (!match) return appleBooksListing(href) ?? googlePlayListing(href);
  const url = new URL(href);
  const variant = [indigo, harperCollins].includes(match[0]) && url.searchParams.get('variant');
  url.search = variant && /^\d+$/.test(variant) ? '?variant=' + variant : '';
  url.hash = '';
  return { store: match[1], url: url.href };
}
