// Only build links to known destinations. Mapping values come from external pages.
const audibleDomains = new Map(Object.entries({
  us: 'com', ca: 'ca', uk: 'co.uk', au: 'com.au', fr: 'fr', de: 'de', it: 'it',
  es: 'es', in: 'in', jp: 'co.jp', mx: 'com.mx'
}));

const destinations = new Map([
  ['Internet Archive', ['https://archive.org/details/', /^[\w-][\w.-]*$/]],
  ['Goodreads', ['https://www.goodreads.com/book/show/', /^\d+$/]],
  ['Google Books', ['https://books.google.com/books?id=', /^[\w-]+$/]],
  ['OCLC/WorldCat', ['https://search.worldcat.org/title/', /^\d+$/]],
  ['LibraryThing', ['https://www.librarything.com/work/', /^\d+$/]],
  ['Anilist', ['https://anilist.co/manga/', /^\d+$/]],
  ['MyAnimeList', ['https://myanimelist.net/manga/', /^\d+$/]],
  ['Kitsu', ['https://kitsu.app/manga/', /^\d+$/]],
  ['AnimePlanet', ['https://www.anime-planet.com/manga/', /^[\w-]+$/]],
  ['MangaUpdates', ['https://www.mangaupdates.com/series/', /^[a-z0-9]+$/i]],
]);

export function faviconUrl(url) {
  const { hostname } = new URL(url);
  if (hostname === 'hardcover.app') return 'icons/third-party/hardcover.svg';
  const host = hostname.startsWith('www.audible.') ? 'www.audible.com' : hostname;
  const ext = [
    'www.hachettebookgroup.com', 'www.harpercollins.com', 'us.macmillan.com',
    'www.goodreads.com', 'www.mangaupdates.com', 'books.apple.com', 'www.penguin.co.uk',
    'www.storytel.com', 'www.indigo.ca', 'www.viz.com', 'www.simonandschuster.com'
  ].includes(host) ? 'png' : 'ico';
  return `icons/third-party/favicons/${host}.${ext}`;
}

export function bookUrl(source, value) {
  const id = String(value ?? '').trim();
  const destination = destinations.get(source);
  if (destination) {
    const [base, pattern] = destination;
    return pattern.test(id) ? base + id : undefined;
  }

  switch (source) {
    case 'Storygraph':
    case 'StoryGraph':
      if (/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return `https://app.thestorygraph.com/books/${id}`;
      break;
    case 'Open Library Edition':
    case 'Open Library Work': {
      const edition = source === 'Open Library Edition';
      const path = edition ? '/books/' : '/works/';
      const key = id.startsWith(path) ? id.slice(path.length) : id;
      if ((edition ? /^OL\d+M$/ : /^OL\d+W$/).test(key)) return 'https://openlibrary.org' + path + key;
      break;
    }
    case 'ASIN': {
      const asin = id.replaceAll('-', '');
      if (/^[A-Z0-9]{10}$/.test(asin)) return `https://www.amazon.com/dp/${asin}`;
      break;
    }
    case 'Audible': {
      const match = id.match(/^([A-Z0-9]{10}):([a-z]{2})$/);
      const domain = match && audibleDomains.get(match[2]);
      if (domain) return `https://www.audible.${domain}/pd/${match[1]}`;
      break;
    }
  }
}

async function fetchMappings(isbn) {
  const response = await fetch(`https://openlibrary.org/isbn/${isbn}.json`, {
    credentials: 'omit', signal: AbortSignal.timeout(8000)
  });
  if (response.status === 404) return {};
  if (!response.ok) throw new Error(`Open Library returned ${response.status}`);
  const data = await response.json();
  if (!data.isbn_13?.some(id => String(id).replaceAll('-', '') === isbn)) return {};

  return {
    'Open Library Edition': [data.key],
    'Open Library Work': data.works?.map(work => work.key),
    'Goodreads': data.identifiers?.goodreads,
    'Google Books': data.identifiers?.google,
    'LibraryThing': data.identifiers?.librarything,
    'OCLC/WorldCat': data.oclc_numbers,
  };
}

// Cache in-flight and completed lookups only for the lifetime of this sidebar.
const lookups = new Map();

export async function relatedMappings(isbn, existing = {}) {
  if (!/^97[89]\d{10}$/.test(isbn)) return {};
  if (!lookups.has(isbn)) {
    if (lookups.size >= 50) lookups.delete(lookups.keys().next().value);
    const request = fetchMappings(isbn).catch(error => {
      lookups.delete(isbn);
      throw error;
    });
    lookups.set(isbn, request);
  }
  const candidates = await lookups.get(isbn);
  const result = {};
  for (const [source, ids] of Object.entries(candidates)) {
    if (!Array.isArray(ids)) continue;
    const known = new Set([existing?.[source]].flat().map(id => bookUrl(source, id)));
    for (const id of ids) {
      const url = bookUrl(source, id);
      if (!url || known.has(url)) continue;
      known.add(url);
      (result[source] ??= []).push(String(id));
    }
  }
  return result;
}
