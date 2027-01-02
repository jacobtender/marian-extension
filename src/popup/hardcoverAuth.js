const clientId = '61d2dfe0-0b93-4680-974d-ceae47cc937a';
const issuer = 'https://api.hardcover.app';
const scope = 'read:catalog write:catalog:append';
export const sessionKey = 'marian.hardcover.oauth';

// This module runs only in the extension sidebar. Keep OAuth credentials in
// extension-origin storage, separate from content scripts and synced settings.
function session() {
  return JSON.parse(localStorage.getItem(sessionKey));
}

export function connected() {
  return Boolean(session());
}

function identity() {
  return globalThis.browser?.identity ?? chrome.identity;
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function randomValue() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function post(endpoint, params) {
  return fetch(issuer + '/oauth2/' + endpoint, {
    method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
    signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({ client_id: clientId, ...params })
  });
}

async function exchange(params) {
  const response = await post('token', params);
  const data = await response.json();
  if (!response.ok || data.error) {
    if (params.grant_type === 'refresh_token' && data.error === 'invalid_grant') {
      localStorage.removeItem(sessionKey);
    }
    throw new Error('Hardcover authorization failed');
  }
  if (!data.access_token || !data.refresh_token || !(data.expires_in > 0) ||
      !scope.split(' ').every(value => data.scope?.split(' ').includes(value))) {
    if (data.refresh_token) await post('revoke', { token: data.refresh_token });
    throw new Error('Hardcover did not grant the required catalog permissions');
  }
  localStorage.setItem(sessionKey, JSON.stringify({
    access: data.access_token,
    refresh: data.refresh_token,
    expires: Date.now() + data.expires_in * 1000
  }));
  return data.access_token;
}

export async function signIn() {
  const redirect = identity().getRedirectURL();
  const verifier = randomValue();
  const state = randomValue();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const url = new URL('https://hardcover.app/oauth2/authorize');
  url.search = new URLSearchParams({
    client_id: clientId, response_type: 'code', redirect_uri: redirect, scope, state,
    code_challenge_method: 'S256', code_challenge: base64url(new Uint8Array(digest))
  });
  const callback = new URL(await identity().launchWebAuthFlow({ url: url.href, interactive: true }));
  const result = callback.searchParams;
  const code = result.get('code');
  if (callback.origin + callback.pathname !== redirect || callback.hash ||
      result.get('state') !== state || result.has('error') || !code ||
      (result.has('iss') && result.get('iss') !== issuer)) {
    throw new Error('Invalid Hardcover callback');
  }
  await navigator.locks.request(sessionKey, async () => {
    if (!connected()) {
      await exchange({ grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier });
    }
  });
}

// Refresh tokens rotate on every use. Re-read under the cross-window lock so
// two sidebars never redeem the same refresh token.
export function accessToken() {
  return navigator.locks.request(sessionKey, async () => {
    const current = session();
    if (!current) return null;
    if (current.expires > Date.now() + 60000) return current.access;
    return exchange({ grant_type: 'refresh_token', refresh_token: current.refresh });
  });
}

export function disconnect() {
  return navigator.locks.request(sessionKey, async () => {
    const current = session();
    localStorage.removeItem(sessionKey);
    if (current && !(await post('revoke', { token: current.refresh })).ok) {
      throw new Error('Hardcover revocation failed');
    }
  });
}
