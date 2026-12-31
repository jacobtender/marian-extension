import publishers from '../shared/publishers.json' with { type: 'json' };

export function publisherKey(name) {
  return name.normalize('NFKC').toLowerCase()
    .replace(/[.'’]/g, '')
    .replace(/[\p{P}\s]+/gu, ' ')
    .trim();
}

const byName = new Map();
for (const publisher of publishers) {
  for (const name of [publisher.name, ...publisher.imprints]) {
    byName.set(publisherKey(name), publisher);
  }
}

export function publisherSearchUrl(template, { title, isbn, author }) {
  const fields = { title, isbn, author };
  const url = template.replace(/\{(title|isbn|author)\}/g, (token, key) => {
    const value = fields[key]?.trim();
    return value ? encodeURIComponent(value) : token;
  });
  // Omit searches when the edition lacks a required field.
  if (/[{}]/.test(url)) return;
  return url;
}

export function publisherLink(details, isbn) {
  if (typeof details.Publisher !== 'string') return;
  const publisher = byName.get(publisherKey(details.Publisher));
  if (!publisher) return;
  const author = details.Contributors?.find(person => person.roles?.includes('Author'))?.name;
  const url = publisherSearchUrl(publisher.searchUrl, { title: details.Title, isbn, author });
  if (url) return { url, icon: 'icons/third-party/favicons/' + publisher.favicon };
}
