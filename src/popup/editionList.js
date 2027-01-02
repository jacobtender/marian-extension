import { editionEditPattern } from '../shared/goodreadsEditions.js';
import { getCurrentTab } from './utils.js';

let comparison;

export function renderEditionList(container, editions, createSpan) {
  const heading = document.createElement('h2');
  heading.textContent = `${editions.length} Goodreads edition IDs`;
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  container.replaceChildren(heading, status);
  if (!editions.length) {
    status.textContent = 'No edition links found. Check that Goodreads has loaded and try again.';
    return;
  }

  const list = document.createElement('table');
  list.className = 'edition-ids';
  const header = list.createTHead().insertRow();
  for (const name of ['Goodreads ID', 'Ratings']) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = name;
    header.append(cell);
  }
  const others = document.createElement('details');
  others.className = 'unmapped-editions';
  const summary = document.createElement('summary');
  const otherList = list.cloneNode(false);
  others.append(summary, otherList);
  container.append(list, others);

  const body = list.createTBody();
  const otherBody = otherList.createTBody();
  const rows = editions.map(({ id, ratings, format, language }) => {
    const row = body.insertRow();
    const cell = row.insertCell();
    const value = createSpan(cell, id, 'value');
    const metadata = document.createElement('small');
    metadata.textContent = `${format || 'Unknown format'} · ${language || 'Unknown language'}`;
    cell.append(metadata);
    row.insertCell().textContent = ratings == null ? '—' : ratings.toLocaleString();
    return { id, row, value };
  });

  function highlight(mapped = [], message) {
    const matches = new Set(mapped);
    const comparing = !message;
    // Move existing rows in rating order so both groups keep their copy handlers.
    for (const { id, row, value } of rows) {
      const matched = matches.has(id);
      value.classList.toggle('matched', matched);
      value.title = matched ? 'Mapped on this edition. Click to copy' : 'Click to copy';
      (comparing && !matched ? otherBody : body).append(row);
    }
    list.hidden = !body.rows.length;
    others.hidden = !otherBody.rows.length;
    if (!comparing) others.open = false;
    summary.textContent = `Unmapped editions (${otherBody.rows.length})`;
    const count = body.rows.length;
    status.textContent = message ?? `${count} ${count === 1 ? 'is' : 'are'} mapped on this Hardcover edition`;
    if (comparing) container.closest('#content').scrollTop = 0;
  }

  comparison = { highlight };
  updateComparison('');
}

export function stopComparison() {
  comparison?.port?.disconnect();
  comparison = undefined;
}

export function updateComparison(url) {
  if (!comparison) return false;
  const { highlight } = comparison;
  stopComparison();
  const session = comparison = { highlight };
  if (!editionEditPattern.test(url)) {
    highlight([], 'Open a Hardcover edition editor to highlight existing mappings.');
    return false;
  }
  highlight([], 'Checking Hardcover mappings…');
  connect(session, url).catch(() => {
    if (session === comparison) highlight([], 'Could not read mappings. Check site access for Hardcover.');
  });
  return true;
}

async function connect(session, url) {
  const tab = await getCurrentTab();
  if (session !== comparison || tab?.url !== url) return;
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['hardcoverMappings.js'] });
  if (session !== comparison) return;
  const port = session.port = chrome.tabs.connect(tab.id, { name: 'goodreads-mappings', frameId: 0 });
  port.onMessage.addListener(ids => {
    if (session !== comparison) return;
    if (ids === null) session.highlight([], 'Waiting for External Mappings…');
    else session.highlight(ids);
  });
  port.onDisconnect.addListener(() => {
    if (session === comparison) session.highlight([], 'Disconnected from the Hardcover editor.');
  });
}
