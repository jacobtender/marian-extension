export function listingAsin(pathname) {
  return pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:\/|$)/)?.[1];
}

export function amazonFormats(root, currentAsin, currentName) {
  if (!currentAsin) return [];
  const options = new Map([[currentAsin, currentName]]);
  for (const swatch of root.querySelectorAll('li[data-asin] [id^="media_format_"].a-button, #tmmSwatches .swatchElement')) {
    const item = swatch.closest('li[data-asin]') || swatch;
    const href = swatch.querySelector('a[href]')?.getAttribute('href');
    const asin = item.dataset.asin || item.dataset.defaultasin || listingAsin(href || '');
    const title = swatch.querySelector('.swatch-title-text, .slot-title span[aria-label], .slot-title');
    const name = (title?.getAttribute('aria-label') || title?.textContent)?.replace(/ Format:$/, '').trim();
    if (name && /^[A-Z0-9]{10}$/.test(asin) && !options.get(asin)) options.set(asin, name);
  }
  return Array.from(options, ([ASIN, name]) => ({ ASIN, 'Edition Format': name }));
}
