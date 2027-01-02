export const editionsPattern = /^https:\/\/www\.goodreads\.com\/work\/editions\/\d+(?:[-.][^/?#]*)?\/?(?:[?#]|$)/;

export function editionsUrl(url) {
  const target = new URL(url);
  target.searchParams.set('per_page', '100');
  target.searchParams.set('expanded', 'true');
  return target.href;
}

function editionMetadata(row) {
  if (!row) return {};
  const text = row.textContent;
  const title = row.querySelector('a.bookTitle')?.textContent.trim()
    || Array.from(row.querySelectorAll('a[href*="/book/show/"]'), a => a.textContent.trim()).find(Boolean);
  const format = title?.match(/\(([^()]+)\)$/)?.[1]
    ?? text.match(/(?:^|[,\n])\s*([^,\n]+?),\s*[\d,]+\s+pages?\b/i)?.[1];
  const language = text.match(/Edition language:\s*(.+?)(?=\s*(?:\n|Average rating:|ISBN:|ASIN:|$))/i)?.[1];
  const metadata = {};
  if (format) metadata.format = format.trim();
  if (language) metadata.language = language.trim();
  return metadata;
}

export function readEditions(root) {
  // Prefer edition rows to avoid unrelated book links elsewhere on the page.
  const container = root.querySelector('#bookEditions, .leftContainer, main') ?? root;
  const rows = container.querySelectorAll(':is(.editionData, .elementList) a[href*="/book/show/"], a.bookTitle[href*="/book/show/"]');
  const links = rows.length ? rows : container.querySelectorAll('a[href*="/book/show/"]');
  const editions = new Map();
  for (const link of links) {
    const id = link.href.match(/^https:\/\/(?:www\.)?goodreads\.com\/(?:\w+\/)?book\/show\/(\d+)(?:[.\-/?#]|$)/)?.[1];
    if (!id || editions.get(id)?.ratings != null) continue;
    const row = link.closest('.elementList') ?? link.closest('.editionData, tr, li, article');
    const count = row?.textContent.match(/\(\s*([\d,]+)\s+ratings?\s*\)/i)?.[1];
    editions.set(id, { id, ratings: count ? Number(count.replaceAll(',', '')) : null, ...editionMetadata(row) });
  }
  return [...editions.values()].sort((a, b) => (b.ratings ?? -1) - (a.ratings ?? -1));
}

export const editionEditPattern = /^https:\/\/hardcover\.app\/editions\/\d+\/edit\/?(?:[?#]|$)/;

export function mappedIds(root) {
  const label = Array.from(root.querySelectorAll('label')).find(el => /^external mappings$/i.test(el.textContent.trim()));
  if (!label) return null;
  const ids = new Set();
  // Saved mappings render as "platform: <a|span>externalId</a|span>".
  for (const value of label.parentElement.querySelectorAll('a, span')) {
    const match = value.parentElement.textContent.trim().match(/^goodreads\s*:\s*(\d+)$/i);
    if (match) ids.add(match[1]);
  }
  return [...ids];
}
