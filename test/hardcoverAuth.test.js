import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { signIn, accessToken, connected, disconnect } from '../src/popup/hardcoverAuth.js';

const redirect = 'https://example.chromiumapp.org/';
const issuer = 'https://api.hardcover.app';
const scope = 'read:catalog write:catalog:append';
const tokens = { access_token: 'first', refresh_token: 'rotate', expires_in: 3600, scope };

function setup(t, callback = url => url) {
  let stored = null;
  globalThis.localStorage = {
    setItem: (_, value) => { stored = value; },
    getItem: () => stored,
    removeItem: () => { stored = null; }
  };
  let queue = Promise.resolve();
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    locks: { request(_, task) {
      const result = queue.then(task);
      queue = result.catch(() => {});
      return result;
    } }
  } });
  const requests = [];
  globalThis.chrome = { identity: {
    getRedirectURL: () => redirect,
    launchWebAuthFlow: async ({ url, interactive }) => {
      assert.equal(interactive, true);
      const auth = new URL(url);
      assert.equal(auth.origin + auth.pathname, 'https://hardcover.app/oauth2/authorize');
      const params = auth.searchParams;
      assert.equal(params.get('redirect_uri'), redirect);
      assert.equal(params.get('scope'), scope);
      assert.equal(params.get('code_challenge_method'), 'S256');
      assert.ok(params.get('state'));
      requests.push(params);
      const result = new URL(redirect);
      result.search = new URLSearchParams({ code: 'authorization', state: params.get('state'), iss: issuer });
      return callback(result).href;
    }
  } };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(tokens));
  return { requests, fetch };
}

test('sign-in binds the authorization code to the browser callback and PKCE verifier', async t => {
  const { requests, fetch } = setup(t);
  await signIn();
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, issuer + '/oauth2/token');
  assert.equal(options.redirect, 'error');
  assert.equal(options.body.get('grant_type'), 'authorization_code');
  assert.equal(options.body.get('code'), 'authorization');
  assert.equal(options.body.get('redirect_uri'), redirect);
  assert.equal(options.body.get('client_id'), requests[0].get('client_id'));
  assert.equal(options.body.has('client_secret'), false);
  const digest = createHash('sha256').update(options.body.get('code_verifier')).digest('base64url');
  assert.equal(digest, requests[0].get('code_challenge'));
  assert.equal(await accessToken(), 'first');
  assert.equal(fetch.mock.callCount(), 1);
  await disconnect();
  assert.equal(connected(), false);
  assert.equal(fetch.mock.calls[1].arguments[0], issuer + '/oauth2/revoke');
  assert.equal(fetch.mock.calls[1].arguments[1].body.get('token'), 'rotate');
});

test('wrong state, origin, path, issuer or denial never trigger an exchange', async t => {
  const { fetch } = setup(t, url => {
    const mutate = changes.shift();
    mutate(url);
    return url;
  });
  const changes = [
    url => url.searchParams.set('state', 'wrong'),
    url => { url.host = 'example.org'; },
    url => { url.pathname = '/other'; },
    url => url.searchParams.set('iss', 'https://example.org'),
    url => url.searchParams.set('error', 'access_denied')
  ];
  for (let i = 0; i < 5; i++) await assert.rejects(signIn(), /Invalid Hardcover callback/);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(connected(), false);
});

test('concurrent refreshes rotate once and disconnect revokes the new refresh token', async t => {
  const { fetch } = setup(t);
  fetch.mock.mockImplementationOnce(async () => Response.json({ ...tokens, expires_in: 20 }));
  await signIn();
  fetch.mock.mockImplementationOnce(async () => Response.json({ ...tokens, access_token: 'second', refresh_token: 'new' }));
  assert.deepEqual(await Promise.all([accessToken(), accessToken()]), ['second', 'second']);
  assert.equal(fetch.mock.callCount(), 2);
  const params = fetch.mock.calls[1].arguments[1].body;
  assert.equal(params.get('grant_type'), 'refresh_token');
  assert.equal(params.get('refresh_token'), 'rotate');
  await disconnect();
  assert.equal(fetch.mock.calls[2].arguments[1].body.get('token'), 'new');
});

test('invalid refresh grants clear the session and partial grants are refused', async t => {
  const { fetch } = setup(t);
  fetch.mock.mockImplementationOnce(async () => Response.json({ ...tokens, expires_in: 20 }));
  await signIn();
  fetch.mock.mockImplementationOnce(async () => Response.json({ error: 'invalid_grant' }, { status: 400 }));
  await assert.rejects(accessToken());
  assert.equal(connected(), false);
  fetch.mock.mockImplementationOnce(async () => Response.json({ ...tokens, scope: 'read:catalog' }));
  await assert.rejects(signIn(), /permissions/);
  assert.equal(connected(), false);
});

test('local disconnect succeeds even if revocation is unavailable', async t => {
  const { fetch } = setup(t);
  await signIn();
  fetch.mock.mockImplementationOnce(async () => new Response('', { status: 503 }));
  await assert.rejects(disconnect());
  assert.equal(connected(), false);
});
