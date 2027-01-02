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

export function storeListing(href) {
  return appleBooksListing(href) ?? googlePlayListing(href);
}
