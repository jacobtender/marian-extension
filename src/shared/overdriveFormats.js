// Different formats can share a release date or ISBN while having distinct identifiers.
export function overdriveFormats({ type, formats = [] }) {
  if (!Array.isArray(formats) || !['ebook', 'audiobook'].includes(type?.id)) return [];

  const options = new Map();
  for (const format of formats) {
    const details = {};
    const name = format.fulfillmentType === 'kindle' ? 'Kindle' : format.name;
    if (name) details['Edition Format'] = name;

    const isbn = format.isbn?.replaceAll('-', '');
    if (isbn?.length === 13 || isbn?.length === 10) details['ISBN-' + isbn.length] = isbn;
    const asin = format.identifiers?.find(item => item.type === 'ASIN')?.value;
    if (asin) details.ASIN = asin;

    if (type.id === 'audiobook' && /^\d+:\d{2}(:\d{2})?$/.test(format.duration)) {
      const units = ['Hours', 'Minutes', 'Seconds'];
      details['Listening Length'] = format.duration.split(':').map((v, i) => Number(v) + ' ' + units[i]);
    }

    if (Object.keys(details).length) options.set(JSON.stringify(details), details);
  }
  return [...options.values()];
}
