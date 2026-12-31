export function fillSummary({ filled, unchanged = [], conflicts = [], missing = [], isbnInUse }) {
  const lines = [filled.length
    ? `Filled ${filled.length} field${filled.length === 1 ? '' : 's'}.`
    : 'No fields changed.'];
  if (unchanged.length) lines.push(`${unchanged.length} already populated.`);
  if (conflicts.length) lines.push(`Kept existing values for ${conflicts.join(', ')}.`);
  if (missing.length) lines.push(`Could not fill ${missing.join(', ')}.`);
  if (isbnInUse) lines.push('Hardcover says this ISBN is already in use.');
  return lines.join(' ');
}
