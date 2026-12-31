const durationHint = 'Select Audiobook in Reading Format to fill the duration.';

function linkedLabels(fields) {
  const labels = new Set(fields);
  // Hardcover stores one duration. Marian shows it in two units.
  if (labels.has('Listening Length Seconds')) labels.add('Listening Length');
  return labels;
}

export function fieldFeedback({ filled, unchanged = [], conflicts = [], blocked = [], formatBlocksDuration, missing = [] }) {
  const feedback = new Map();
  function mark(fields, status, title) {
    for (const field of linkedLabels(fields)) feedback.set(field, { status, title });
  }
  mark(unchanged, 'matched', 'Already matches the value on Hardcover');
  // An existing cover is preserved without comparing the images.
  if (unchanged.includes('Cover')) mark(['Cover'], 'blocked', 'Kept the existing Hardcover cover');
  mark(filled, 'filled', 'Filled by Marian on this form');
  mark(conflicts, 'mismatched', 'Kept a different value already on the form');
  mark(blocked, 'blocked', 'Hardcover has disabled or restricted this field');
  if (formatBlocksDuration) mark(['Listening Length Seconds'], 'blocked', durationHint);
  mark(missing, 'failed', 'Marian could not fill this field');
  if (feedback.has('Audible mapping')) {
    const entry = feedback.get('Audible mapping');
    if (entry.status === 'filled') entry.title = 'Audible mapping prepared. Review and click Create on Hardcover.';
    feedback.set('Mappings', entry);
  }
  return feedback;
}

export function fillSummary({ mappingPrepared, isbnInUse }) {
  const lines = [];
  if (mappingPrepared) lines.push('Review the Audible mapping and click Create on Hardcover.');
  if (isbnInUse) lines.push('Hardcover says this ISBN is already in use.');
  return lines.join(' ');
}
