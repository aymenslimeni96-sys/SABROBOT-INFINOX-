import assert from 'node:assert/strict';
import { consumeOAuthState, createOAuthState } from '../server/oauthHelpers.ts';

const { state, nonce } = createOAuthState('https://example.test/auth/callback');

assert.equal(
  consumeOAuthState(state, undefined).valid,
  false,
  'OAuth state must fail when the browser nonce cookie is missing',
);

const wrong = createOAuthState('https://example.test/auth/callback');
assert.equal(
  consumeOAuthState(wrong.state, 'incorrect-nonce').valid,
  false,
  'OAuth state must fail when the browser nonce cookie does not match',
);

const valid = createOAuthState('https://example.test/auth/callback');
const validResult = consumeOAuthState(valid.state, valid.nonce);
assert.equal(validResult.valid, true, 'OAuth state must pass with the matching nonce cookie');
assert.equal(validResult.redirectUri, 'https://example.test/auth/callback');

console.log('ALL OAUTH HELPER TESTS PASSED (3/3)');
