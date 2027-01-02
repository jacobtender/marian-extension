import { editionIdentifiers, importIdentifier, lookupEdition, upsertBook } from './hardcoverLookup.js';
import { accessToken, connected, disconnect, sessionKey, signIn } from './hardcoverAuth.js';

let busy = false;

function updateAccount(message = '') {
  const account = document.querySelector('#hardcover-account');
  const active = connected();
  const button = account.querySelector('button');
  button.textContent = active ? 'Disconnect' : 'Sign in with Hardcover';
  button.disabled = busy;
  account.querySelector('[role=status]').textContent = message || (active ? 'Connected to Hardcover' : '');
}

function accountChanged(message) {
  updateAccount(message);
  document.querySelector('.hardcover-action')?.dispatchEvent(new Event('accountchange'));
}

async function changeAccount() {
  if (busy) return;
  busy = true;
  const leaving = connected();
  updateAccount(leaving ? 'Disconnecting…' : 'Waiting for Hardcover…');
  let message = '';
  try {
    if (leaving) await disconnect();
    else await signIn();
  } catch {
    message = leaving ? 'Disconnected locally. Check connected apps on Hardcover to revoke access.'
      : 'Sign-in did not finish. Check the redirect URI and catalog permissions in Hardcover.';
  } finally {
    busy = false;
    accountChanged(message);
  }
  return message;
}

export function setupHardcoverAccount() {
  const account = document.querySelector('#hardcover-account');
  account.querySelector('button').onclick = changeAccount;
  window.addEventListener('storage', event => {
    if (event.key === sessionKey && (!event.newValue || !event.oldValue)) accountChanged();
  });
  updateAccount();
}

export function renderHardcover(section, details, showEdition) {
  const ids = editionIdentifiers(details);
  if (!Object.keys(ids).length || details['ISBN-mismatch']) return;

  const entry = importIdentifier(ids, details.Mappings);
  section.className = 'hardcover-action';
  section.setAttribute('role', 'status');
  let revision = 0;
  let importing = false;

  function found(url) {
    showEdition(url);
    section.removeEventListener('accountchange', check);
  }

  function button(label, action) {
    const element = document.createElement('button');
    element.textContent = label;
    element.onclick = action;
    return element;
  }

  function retry(message) {
    section.replaceChildren(message + ' ', button('Check again', check));
    if (!connected()) section.append(' ', button('Sign in with Hardcover', login));
  }

  async function login() {
    if (busy) return;
    section.textContent = 'Waiting for Hardcover…';
    const error = await changeAccount();
    if (error) {
      revision++;
      retry('Sign-in did not finish. See Settings for connection details.');
    }
  }

  async function add(event) {
    if (!connected()) return login();
    importing = true;
    const action = event.currentTarget;
    action.disabled = true;
    action.textContent = 'Adding to Hardcover…';
    try {
      const imported = await upsertBook(entry, await accessToken());
      if (imported.state === 'failed') {
        if (!imported.url) return retry(imported.message);
        section.textContent = imported.message;
      } else {
        action.textContent = imported.state === 'created' ? 'Added to Hardcover' : 'Edition already on Hardcover';
      }
      found(imported.url);
      if (imported.state === 'created') {
        try {
          await (globalThis.browser ?? chrome).tabs.create({ url: imported.url, active: true });
          section.remove();
        } catch {
          section.textContent = 'Added to Hardcover. Use External links to open the edition.';
        }
      }
    } catch {
      updateAccount();
      retry('Could not confirm the import. Check the edition before trying again.');
    } finally {
      importing = false;
    }
  }

  async function check() {
    if (importing) return;
    const current = ++revision;
    section.textContent = 'Checking Hardcover…';
    try {
      const match = await lookupEdition(ids, connected() ? await accessToken() : null);
      if (current !== revision) return;
      if (match.state === 'found') {
        section.replaceChildren();
        found(match.url);
      } else if (match.state === 'needs-token') {
        section.replaceChildren(button('Sign in with Hardcover', login), ' to check this ASIN.');
      } else if (!entry) {
        section.textContent = 'No valid import identifier was found for this edition.';
      } else {
        const action = button('Add to Hardcover', add);
        action.className = 'hardcover-import';
        section.replaceChildren(action);
      }
    } catch {
      if (current !== revision) return;
      updateAccount();
      retry('Could not check Hardcover.');
    }
  }

  section.addEventListener('accountchange', check);
  check();
}
