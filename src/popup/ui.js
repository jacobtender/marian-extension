import { fieldFeedback, fillSummary } from "./fillSummary.js";
import { bookUrl, faviconUrl, relatedMappings } from "./bookLinks.js";
import { publisherLink } from "./publisherLinks.js";
import { getInstallSource } from "../shared/installSource.js";
import { runtime } from "../shared/utils.js";
import { tryGetDetails, fillHardcoverFormInTab } from "./messaging.js";
import { buildBugReportUrl } from "./bugReport.js";
import { isAllowedUrl, normalizeUrl } from "../extractors";
import { getISBN13CheckDigit, setLastFetchedUrl, getLastFetchedUrl, getCurrentTab, SetupSettings, getLocalDateFormat, orderedKeys, normalizeDetails, notifyBackground, setLastFetchedDetails, getLastFetchedDetails } from "./utils.js";
import { getHardcoverEditTarget, isHardcoverEditUrl } from "../shared/hardcover";


const settingsManager = SetupSettings(document.querySelector("#settings"), {
  hyphenateIsbn: {
    type: "selection", label: "Hyphenate ISBNs", options: {
      // yes: "Yes",
      no: "No (Hardcover)",
      none: "Leave Alone",
    }, default: "none"
  },
  dateFormat: {
    type: "selection", label: "Format date", default: "local", options: {
      local: `Local format (${getLocalDateFormat()})`,
      ymd: "yyyy-mm-dd",
      dmy: "dd/mm/yyyy",
      mdy: "mm/dd/yyyy",
    }
  },
  filterNonHardcover: { type: "toggle", label: "Filter out non-Hardcover fields", default: false },
  showGenresAndTags: { type: "toggle", label: "Show genres and tags", default: false },
  autoRelatedIds: { type: "toggle", label: "Look up ISBNs on Open Library automatically", default: true },
  keepFields: { type: "toggle", label: "Always display non-present Hardcover fields", default: false },
});

// DOM refs (looked up when functions are called)
function statusBox() { return document.getElementById('status'); }
function detailsBox() { return document.getElementById('details'); }

function copyToClipboard(text, labelEl) {
  navigator.clipboard.writeText(text).then(() => {
    const existing = labelEl.querySelector('.feedback');
    if (existing) existing.remove();
    const feedback = document.createElement('span');
    feedback.className = 'feedback';
    feedback.textContent = 'Copied!';
    labelEl.appendChild(feedback);
    setTimeout(() => feedback.remove(), 2000);
  });
}

function downloadImage(url, bookId) {
  const safeId = String(bookId || '').replace(/[^a-z0-9]/gi, '');
  const filename = `${safeId}_cover.jpg`;

  chrome.downloads.download({
    url: url,
    filename: filename,
    saveAs: false,
    conflictAction: 'uniquify'
  }, (downloadId) => {
    if (chrome.runtime.lastError) {
      console.error('Image download failed:', chrome.runtime.lastError);
      showStatus(`Download failed: ${chrome.runtime.lastError.message}`);
    } else {
      console.log('Image download started, ID:', downloadId);
    }
  });
}


function createSpan(parent, text, className, copyValue) {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = text;
  span.title = 'Click to copy';
  span.style.cursor = 'pointer';

  span.addEventListener('click', () => copyToClipboard(copyValue || text, parent));

  parent.appendChild(span);
}

async function renderExternalLinks(container, details, autoRelatedIds) {
  const section = document.createElement('section');
  section.className = 'external-links';
  const heading = document.createElement('h2');
  heading.textContent = 'External links';
  const links = document.createElement('div');
  const seen = new Set();

  function addLink(url, label, title, iconPath) {
    if (!url || seen.has(url)) return;
    seen.add(url);
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const icon = document.createElement('img');
    icon.alt = '';
    icon.addEventListener('error', () => icon.remove());
    icon.src = iconPath ?? faviconUrl(url);
    link.append(icon, label);
    link.title = title;
    links.appendChild(link);
  }

  const isbn = details['ISBN-13']?.replaceAll('-', '');
  const validIsbn = /^97[89]\d{10}$/.test(isbn) && getISBN13CheckDigit(isbn) === isbn.at(-1);
  if (validIsbn) {
    addLink('https://hardcover.app/search?q=' + isbn, 'Hardcover', 'Search Hardcover by ISBN');
  }
  addLink(bookUrl('ASIN', details.ASIN), 'Amazon', 'Open on Amazon');
  function addMappings(mappings, related = false) {
    for (const [source, values] of Object.entries(mappings ?? {})) {
      const ids = [...new Set([values].flat().map(String))];
      for (const id of ids) {
        const label = ids.length > 1 || (related && details.Mappings?.[source]) ? `${source} · ${id}` : source;
        addLink(bookUrl(source, id), label, `Open ${source} ${id}`);
      }
    }
  }
  addMappings(details.Mappings);
  const publisher = publisherLink(details, validIsbn && !details['ISBN-mismatch'] ? isbn : undefined);
  if (publisher) addLink(publisher.url, 'Publisher', `Search ${details.Publisher}`, publisher.icon);
  if (!links.childElementCount) return;
  section.append(heading, links);
  container.appendChild(section);

  if (!autoRelatedIds || !validIsbn || details['ISBN-mismatch']) return;
  try {
    const matches = await relatedMappings(isbn, details.Mappings);
    if (!section.isConnected || !Object.keys(matches).length) return;
    addMappings(matches, true);

    const ids = document.createElement('details');
    ids.className = 'related-ids';
    const summary = document.createElement('summary');
    summary.textContent = 'Related IDs from Open Library';
    ids.appendChild(summary);
    for (const [source, values] of Object.entries(matches)) {
      renderRow(ids, source, values);
    }
    section.before(ids);
  } catch (error) {
    console.warn('Open Library lookup failed', error);
  }
}

function fieldLabel(key, compact = false) {
  const label = document.createElement('span');
  label.className = compact ? 'label compact-label' : 'label';
  label.dataset.field = key;
  label.textContent = (key === 'ASIN' ? 'Amazon ASIN' : key) + (compact ? '' : ':');
  return label;
}

// Ignore a late response if the sidebar has switched sources, editions or tabs.
let fillRevision = 0;
function clearFillFeedback() {
  fillRevision++;
  for (const label of detailsBox()?.querySelectorAll('[data-fill-result]') ?? []) {
    delete label.dataset.fillResult;
    label.removeAttribute('title');
  }
  const status = statusBox();
  if (status?.hasAttribute('data-fill-status')) {
    status.removeAttribute('data-fill-status');
    status.style.display = 'none';
  }
}

function highlightFillResults(result) {
  const feedback = fieldFeedback(result);
  for (const label of detailsBox().querySelectorAll('.label[data-field]')) {
    const entry = feedback.get(label.dataset.field);
    if (!entry) continue;
    label.dataset.fillResult = entry.status;
    label.title = entry.title;
  }
}

function renderRow(container, key, value) {
  const div = document.createElement('div');
  div.className = 'row';

  const addText = (text) => div.appendChild(document.createTextNode(text));
  const addSpan = (text, className, copyValue) => createSpan(div, text, className, copyValue);

  div.appendChild(fieldLabel(key));
  addText(' ');

  // Data
  const isContributors = key === 'Contributors' && Array.isArray(value) && value[0]?.roles;
  const isMappings = key === "Mappings" && value && typeof value === 'object';

  if (isContributors) {
    value.forEach((contributor, i) => {
      addSpan(contributor.name, 'value contributor-name');

      if (contributor.roles?.length) {
        addText(' (');
        contributor.roles.forEach((role, rI) => {
          addSpan(role, 'value contributor-role');
          if (rI !== contributor.roles.length - 1) addText(', ');
        });
        addText(')');
      }

      if (i !== value.length - 1) addText(', ');
    });
  } else if (isMappings) {
    const flatList = [];
    Object.entries(value).forEach(([source, ids]) => {
      for (const id of [ids].flat()) {
        if (id != null && id !== '') flatList.push({ id: String(id), source });
      }
    });

    flatList.sort((a, b) => a.source.localeCompare(b.source) || a.id.localeCompare(b.id));

    flatList.forEach((item, i) => {
      addSpan(item.id, 'value mapping-id');
      addText(" (");
      addSpan(item.source === 'Audible' ? 'Audible ASIN' : item.source, 'value mapping-name', item.source);
      addText(")");
      if (i !== flatList.length - 1) addText(', ');
    });
  } else if (Array.isArray(value)) {
    // Check for Standard Arrays
    value.forEach((item, i) => {
      let copyVal = item;

      // Special handling for Listening Length (copy digits only)
      if (key === 'Listening Length') {
        const match = item.match(/\d+/);
        if (match) copyVal = match[0];
      }

      addSpan(item, 'value', copyVal);

      if (i !== value.length - 1) {
        const separator = ['Author', 'Narrator', 'Genres', 'Tags', 'Categories'].includes(key) ? ', ' : ' ';
        addText(separator);
      }
    });
  } else {
    const className = (key === 'Description') ? 'value description' : 'value';
    addSpan(value, className);
  }

  container.appendChild(div);
}

export async function renderDetails(details, tabId) {
  const settings = await settingsManager.get();
  const container = detailsBox();
  if (!container) return;

  const { amazonOptions, formatOptions = [], ...shared } = details;
  const options = amazonOptions || formatOptions;
  const content = document.createElement('div');
  container.replaceChildren(content);
  let current = amazonOptions ? shared : { ...shared, ...options[0] };
  const render = () => {
    if (!content.isConnected) return;
    setLastFetchedDetails(current);
    renderDetailsWithSettings(current, settings, content);
  };

  if (options.length > 1) {
    const label = document.createElement('label');
    label.className = 'format-picker';
    const select = document.createElement('select');
    options.forEach((format, index) => {
      const name = format['Edition Format'] || shared['Edition Format'] || 'Format';
      const id = format['ISBN-13'] || format['ISBN-10'] || format.ASIN;
      select.add(new Option(`${index + 1}. ${name}${id ? ' · ' + id : ''}`));
    });
    const status = document.createElement('div');
    status.className = 'format-status';
    status.setAttribute('role', 'status');
    const cache = new Map([[0, shared]]);
    let selected = 0;
    select.addEventListener('change', async () => {
      const index = select.selectedIndex;
      const format = options[index];
      status.textContent = '';
      if (!amazonOptions) {
        current = { ...shared, ...format };
      } else {
        if (!cache.has(index)) {
          status.textContent = 'Loading edition…';
          status.classList.add('loading');
          content.hidden = true;
          select.disabled = true;
          try {
            const edition = await chrome.tabs.sendMessage(tabId, { type: 'getAmazonEdition', asin: format.ASIN });
            if (edition?.ASIN !== format.ASIN) throw new Error('Edition unavailable');
            cache.set(index, edition);
            status.textContent = '';
          } catch {
            select.selectedIndex = selected;
            status.textContent = 'Could not load that Amazon edition. Showing the previous format.';
            return;
          } finally {
            status.classList.remove('loading');
            content.hidden = false;
            select.disabled = false;
          }
        }
        current = cache.get(index);
      }
      selected = index;
      render();
    });
    label.append('Format', select);
    container.prepend(label, status);
  }

  render();
  const unsub = settingsManager.subscribe((changes) => {
    if (!content.isConnected) {
      unsub();
      return;
    }
    Object.entries(changes).forEach(([setting, { newValue }]) => settings[setting] = newValue);
    render();
  });
}

function renderDetailsWithSettings(details, settings, container) {
  clearFillFeedback();
  details = normalizeDetails(details, settings, false);
  console.log('[Extension] Rendering details:', details);
  console.log('[Extension] Rendering settings:', settings);

  container.replaceChildren();

  const isEmpty = Object.keys(details).length === 0;
  if (isEmpty) return;

  const sideBySideWrapper = document.createElement('div');
  sideBySideWrapper.style.display = 'flex';
  sideBySideWrapper.style.alignItems = 'flex-start';
  sideBySideWrapper.style.gap = '1rem';

  const img = document.createElement('img');
  img.alt = 'Cover Image';
  img.style.maxWidth = '100px';
  img.style.minHeight = '100px';
  img.loading = 'lazy'; // lazy load for performance

  if (details.img) {
    img.src = details.img;
    img.title = 'Click to download';
    img.style.cursor = 'pointer';
    img.addEventListener('click', () => {
      const fallbackId =
        details['ISBN-13'] ||
        details['ISBN-10'] ||
        details['ASIN'] ||
        Object.values(details['Mappings'] || {})[0] ||
        details['Title'] ||
        Date.now();
      downloadImage(details.img, fallbackId);
    });
  } else {
    img.src = "icons/third-party/hardcover.svg";
    img.style.cursor = "auto";
    img.style.userSelect = "none";
    img.draggable = false;
  }

  const imgWrapper = document.createElement('div');
  imgWrapper.style.display = 'flex';
  imgWrapper.style.flexDirection = 'column';
  imgWrapper.style.alignItems = 'center';
  imgWrapper.style.position = 'relative';
  imgWrapper.style.maxWidth = '100px';

  imgWrapper.append(fieldLabel('Cover', true), img);

  if (details.imgScore && typeof details.imgScore === 'number') {
    const label = document.createElement('span');
    label.className = 'img-score-label';
    label.textContent = details.imgScore.toLocaleString();

    if (details.imgScore < 33000) {
      label.style.background = '#c0392b';
      label.title = 'Low resolution (ex: 133 x 200)';
      label.textContent = 'Poor';
    } else if (details.imgScore < 100000) {
      label.style.background = '#f39c12';
      label.title = 'Medium resolution (ex: 200 x 300)';
      label.textContent = 'Medium';
    } else {
      label.style.background = '#27ae60';
      label.title = 'High resolution (ex: 300 x 450)';
      label.textContent = 'High';
    }

    imgWrapper.appendChild(label);
  }

  sideBySideWrapper.appendChild(imgWrapper);

  const textWrapper = document.createElement('div');
  textWrapper.style.flex = '1';

  if (details.Title) {
    const titleDiv = document.createElement('div');
    titleDiv.className = 'row';

    titleDiv.appendChild(fieldLabel('Title', true));
    createSpan(titleDiv, details.Title, "value title");

    textWrapper.appendChild(titleDiv);
  }

  if (details.Description) {
    const descDiv = document.createElement('div');
    descDiv.className = 'row';

    descDiv.appendChild(fieldLabel('Description', true));
    createSpan(descDiv, details.Description, "value description");

    textWrapper.appendChild(descDiv);
  }

  sideBySideWrapper.appendChild(textWrapper);
  container.appendChild(sideBySideWrapper);

  if (details.Series || details['Series Place']) {
    const metaTop = document.createElement('div');
    metaTop.style.margin = '8px 0 0 0';
    if (details.Series) renderRow(metaTop, 'Series', details.Series);
    if (details['Series Place']) renderRow(metaTop, 'Series Place', details['Series Place']);
    container.appendChild(metaTop);
  }

  const hr = document.createElement('hr');
  container.appendChild(hr);

  const rendered = new Set(['Series', 'Series Place']);
  orderedKeys.forEach(key => {
    if (key in details) {
      renderRow(container, key, details[key]);
      rendered.add(key);
    }

    // show warnings
    if (["ISBN-10", "ISBN-13"].includes(key)) {
      const valid = details[`${key}-valid`];
      if (!valid && valid != undefined) {
        const div = document.createElement('div');
        div.className = 'row warning';
        div.appendChild(document.createTextNode(
          "WARNING: The ISBN above is invalid!"
        ));
        container.appendChild(div);
      }
    }
    if ("ISBN-13" === key) {
      if ("ISBN-mismatch" in details && details["ISBN-mismatch"]) {
        const div = document.createElement('div');
        div.className = 'row warning';
        div.appendChild(document.createTextNode(
          "WARNING: The ISBN-10 and ISBN-13 do not belong to the same book"
        ));
        container.appendChild(div);
      }
    }
  });

  const filteredKeys = ['img', 'imgScore', 'Title', 'Description', "ISBN-10-valid", "ISBN-13-valid", "ISBN-mismatch"];
  Object.entries(details).forEach(([key, value]) => {
    if (filteredKeys.includes(key) || rendered.has(key)) return;
    renderRow(container, key, value);
  });
  renderExternalLinks(container, details, settings.autoRelatedIds);
}

export function showStatus(message, options = {}) {
  const statusEl = statusBox();
  const detailsEl = detailsBox();
  if (!statusEl || !detailsEl) return;
  const { preserveDetails = false } = options;
  if (!preserveDetails) clearFillFeedback();
  statusEl.style.display = 'block';
  statusEl.innerHTML = message;
  if (!preserveDetails) {
    statusEl.style.marginBottom = '';
    detailsEl.style.display = 'none';
  } else {
    statusEl.style.marginBottom = '12px';
    detailsEl.style.display = 'block';
  }
}

export function showDetails() {
  const detailsEl = detailsBox();
  const statusEl = statusBox();
  if (!detailsEl) return;
  detailsEl.style.display = 'block';
  if (statusEl) {
    statusEl.style.display = 'none';
    statusEl.style.marginBottom = '';
  }
}

// DEBUG: Sidebar logger: mirrors console.* into a sidebar status area
export function initSidebarLogger() {
  let host = document.getElementById('sidebar-status');
  if (!host) {
    host = document.createElement('div');
    host.id = 'sidebar-status';
    host.style.cssText = 'font:12px/1.4 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; padding:8px 12px; margin-bottom: 2rem; max-height:160px; overflow:auto;';
    const container = detailsBox() || document.body;
    container.parentNode.insertBefore(host, container);
  }

  const append = (level, parts) => {
    const line = document.createElement('div');
    line.style.margin = '2px 0';
    if (level === 'warn') line.style.color = '#9a6b00';
    if (level === 'error') line.style.color = '#b00020';
    if (level === 'debug') line.style.opacity = '0.8';
    const ts = new Date().toLocaleTimeString();
    const text = parts.map(p => { try { return typeof p === 'string' ? p : JSON.stringify(p); } catch { return String(p); } }).join(' ');
    line.textContent = `[${ts}] ${level.toUpperCase()}: ${text}`;
    host.appendChild(line);
    host.scrollTop = host.scrollHeight;
  };

  ['log', 'warn', 'error', 'debug'].forEach(fn => {
    const original = console[fn].bind(console);
    console[fn] = (...args) => { append(fn, args); original(...args); };
  });

  console.debug('Sidebar logger initialized');
}

export function addRefreshButton() {
  const container = document.getElementById('content') || document.body;

  if (document.getElementById('refresh-button')) return;

  const btn = document.createElement('button');
  btn.id = 'refresh-button';
  btn.textContent = 'Refresh details from current tab';
  btn.style.display = 'none';

  btn.addEventListener('click', async () => {
    if (btn.disabled) return; // bail if not allowed
    showStatus("Refreshing...");

    const tab = await getCurrentTab();
    await getDetailsForTab(tab);
  });

  container.prepend(btn);
}

export function addFillHardcoverButton() {
  const container = document.getElementById('content') || document.body;

  if (document.getElementById('fill-hardcover-button')) return;

  const btn = document.createElement('button');
  btn.id = 'fill-hardcover-button';
  btn.textContent = 'Fill Hardcover form';
  btn.style.display = 'none';

  btn.addEventListener('click', async () => {
    if (btn.disabled || detailsBox()?.querySelector('.format-picker select:disabled')) return;

    clearFillFeedback();
    const revision = fillRevision;
    const details = getLastFetchedDetails();
    if (!details) {
      showStatus("Check out details from a supported source page before filling a Hardcover form.");
      return;
    }

    const tab = await getCurrentTab();
    if (revision !== fillRevision || !isHardcoverEditUrl(tab?.url)) return;
    btn.disabled = true;
    statusBox().dataset.fillStatus = "";
    showStatus("Filling Hardcover form...", { preserveDetails: true });

    try {
      // HTML date controls require ISO dates regardless of the sidebar display preference.
      const settings = { ...await settingsManager.get(), dateFormat: "ymd" };
      const result = await fillHardcoverFormInTab(tab, normalizeDetails(details, settings, false));
      if (revision !== fillRevision) return;
      highlightFillResults(result);
      const message = fillSummary(result);
      statusBox().textContent = message;
      if (!message) showDetails();
    } catch (err) {
      if (revision !== fillRevision) return;
      const message = err?.message || String(err);
      if (message.startsWith('MISSING_PERMISSION:')) {
        const origin = message.split('MISSING_PERMISSION:')[1];
        showStatus(`Permissions missing for ${origin}.<br/>
<button
  id="permGrant"
  data-origin="${origin}"
  data-tab-id="${tab.id}"
>Grant Permissions</button>`, { preserveDetails: true });
        return;
      }

      showStatus(err.message || String(err), { preserveDetails: true });
    } finally {
      btn.disabled = false;
    }
  });

  container.prepend(btn);
}

async function getDetailsForTab(tab) {
  try {
    const details = await tryGetDetails(tab)
    showDetails();
    await renderDetails(details, tab.id);

    // 👇 After refreshing, set last fetched & disable if same tab
    setLastFetchedUrl(tab?.url || "");
    getCurrentTab().then((activeTab) => {
      updateRefreshButtonForUrl(activeTab?.url || "");
      updateFillHardcoverButtonForUrl(activeTab?.url || "");
    });
  } catch (err) {
    console.error("fetch details fail", err);
    const message = err?.message || String(err);
    if (message.startsWith('MISSING_PERMISSION:')) {
      const origin = message.split('MISSING_PERMISSION:')[1];
      showStatus(`Permissions missing for ${origin}.<br/>
<button 
  id="permGrant" 
  data-origin="${origin}"
  data-tab-id="${tab.id}"
>Grant Permissions</button>`);
      return;
    }
    showStatus("An issue occurred when fetching data");
    notifyBackground("REFRESH_ICON", { tab });
  }
}

export function updateRefreshButtonForUrl(url) {
  const btn = document.getElementById('refresh-button');
  const statusEl = statusBox();
  if (!btn) return;

  if (isHardcoverEditUrl(url)) {
    btn.style.display = 'none';
    btn.disabled = true;
    btn.classList.remove('refresh-enabled', 'refresh-disabled', 'refresh-unsupported');
    return;
  }

  const allowed = isAllowedUrl(url);
  const norm = normalizeUrl(url);
  const alreadyFetched = norm === getLastFetchedUrl();
  const enabled = allowed && !alreadyFetched;

  // always visible
  btn.style.display = 'flex';

  // set functional disabled state
  btn.disabled = !enabled;

  // reset classes
  btn.classList.remove('refresh-enabled', 'refresh-disabled', 'refresh-unsupported');

  if (!allowed) {
    btn.classList.add('refresh-unsupported');
    btn.textContent = 'This page is not supported';
  } else if (alreadyFetched) {
    btn.classList.add('refresh-disabled');
    btn.textContent = 'You have these details checked out';
  } else {
    btn.classList.add('refresh-enabled');
    btn.textContent = 'Check out details from current tab';
  }

  if (statusEl && allowed) statusEl.style.display = 'none';
}

export function updateFillHardcoverButtonForUrl(url) {
  clearFillFeedback();
  const btn = document.getElementById('fill-hardcover-button');
  const statusEl = statusBox();
  if (!btn) return;

  const target = getHardcoverEditTarget(url);
  if (!target) {
    btn.style.display = 'none';
    btn.disabled = true;
    return;
  }

  const details = getLastFetchedDetails();
  btn.style.display = details ? 'flex' : 'none';
  btn.disabled = !details;
  btn.classList.remove('fill-enabled', 'fill-disabled');
  btn.classList.add(details ? 'fill-enabled' : 'fill-disabled');
  btn.textContent = details
    ? `Fill Hardcover ${target} form`
    : `Check out details, then fill Hardcover ${target} form`;

  if (statusEl && details) statusEl.style.display = 'none';
}

export function checkActiveTabAndUpdateButton() {
  getCurrentTab().then((tab) => {
    updateRefreshButtonForUrl(tab?.url || "");
  });
}

// Listener for request permissions button
document.addEventListener("click", function(event) {
  const btn = event.target.closest("button");
  if (!btn) return;

  if (btn.id === "permGrant" && btn.dataset.origin && btn.dataset.tabId) {
    const origin = btn.dataset.origin;
    const tabId = Number(btn.dataset.tabId);
    if (Number.isNaN(tabId) || btn.dataset.tabId.trim() === "") return // invalid id

    chrome.permissions.request({ origins: [origin] }, (granted) => {
      if (!granted) {
        showStatus("Permissions denied. Cannot proceed.");
        return;
      }

      if (origin === 'https://hardcover.app/*') {
        showDetails();
        return;
      }

      // Retry immediately
      showStatus("Permissions granted. Reloading...");
      chrome.tabs.get(tabId, async (tab) => {
        await getDetailsForTab(tab);
      });
    });
  }
});

// Footer
async function setupVersionChip() {
  const chip = document.querySelector("#version-number");
  chip.textContent = "v" + runtime.getManifest().version;

  const source = await getInstallSource();
  if (source) chip.append(" · " + source);
}

setupVersionChip();

document.querySelector(".bug-drawer a").addEventListener("click", async (event) => {
  event.preventDefault();
  const fallback = event.currentTarget.href;
  try {
    const [tab, settings] = await Promise.all([getCurrentTab(), settingsManager.get()]);
    const url = await buildBugReportUrl(tab?.url, settings);
    await chrome.tabs.create({ url });
  } catch {
    await chrome.tabs.create({ url: fallback });
  }
});

async function setupFooterDrawers() {
  const buttons = document.querySelectorAll(".footer-icons button[aria-controls]");

  function showDrawer(activeId) {
    for (const button of buttons) {
      const id = button.getAttribute("aria-controls");
      button.setAttribute("aria-expanded", String(id === activeId));
      document.getElementById(id).inert = id !== activeId;
    }
  }

  const storage = globalThis.browser?.storage?.local ?? chrome.storage.local;
  const { footerDrawer = "hardcover-content" } = await storage.get("footerDrawer").catch(() => ({}));
  showDrawer(footerDrawer);

  function selectDrawer(footerDrawer) {
    showDrawer(footerDrawer);
    storage.set({ footerDrawer }).catch(error => console.warn("Could not save drawer preference", error));
  }

  for (const button of buttons) {
    const panel = document.getElementById(button.getAttribute("aria-controls"));
    button.addEventListener("click", event => {
      const isOpen = button.getAttribute("aria-expanded") === "true";
      selectDrawer(isOpen ? null : panel.id);
      // Panels precede their buttons in tab order. Enter the panel on keyboard activation.
      if (!isOpen && event.detail === 0) {
        panel.querySelector("a[href], select, input")?.focus({ preventScroll: true });
      }
    });
  }

  document.getElementById("footer").addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    const active = document.querySelector('.footer-icons button[aria-expanded="true"]');
    if (!active) return;
    event.preventDefault();
    selectDrawer(null);
    active.focus();
  });
}

setupFooterDrawers();
