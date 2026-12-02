import assert from 'node:assert/strict';
import { test } from 'node:test';
import { signInChanged } from '../src/lib/auth-tabs.ts';

const dev = 'comp3500.dev-session';
const supabase = 'sb-abcdefgh-auth-token';
const devSession = (email, token = 't1') => JSON.stringify({ accessToken: token, email, expiresAt: 1 });
const jwt = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
const supabaseSession = (id, aal, methods, extra = {}) => JSON.stringify({ access_token: jwt({ aal, amr: methods.map((method) => ({ method })), ...extra }), user: { id } });
const change = (key, oldValue, newValue) => signInChanged({ key, oldValue, newValue });

test('signing in, signing out and switching account are changes', () => {
	assert.equal(change(dev, null, devSession('a@example.com')), true);
	assert.equal(change(dev, devSession('a@example.com'), null), true);
	assert.equal(change(dev, devSession('a@example.com'), devSession('b@example.com')), true);
	assert.equal(change(supabase, null, supabaseSession('u1', 'aal2', ['totp', 'otp'])), true);
	assert.equal(change(supabase, supabaseSession('u1', 'aal2', ['totp']), null), true);
});

test('a refreshed token for the same person is not a change', () => {
	assert.equal(change(dev, devSession('a@example.com', 't1'), devSession('a@example.com', 't2')), false);
	assert.equal(change(supabase, supabaseSession('u1', 'aal2', ['totp']), supabaseSession('u1', 'aal2', ['totp'], { exp: 99 })), false);
});

test('a sign-in that still owes a second factor does not count as signed in', () => {
	const half = supabaseSession('u1', 'aal1', ['otp']);
	assert.equal(change(supabase, null, half), false, 'other tabs must not start their own enrolment');
	assert.equal(change(supabase, half, supabaseSession('u1', 'aal2', ['totp', 'otp'])), true, 'finishing the code is the sign-in');
	assert.equal(change(supabase, half, null), false, 'cancelling a half sign-in changes nothing for the others');
});

test('Google needs no second factor, so it counts at once', () => {
	assert.equal(change(supabase, null, supabaseSession('g1', 'aal1', ['oauth'])), true);
});

test('other storage and damaged values never reload by mistake', () => {
	assert.equal(change('comp3500.custom-build.v1', 'a', 'b'), false);
	assert.equal(change(null, null, null), false);
	assert.equal(change(supabase.replace('-auth-token', '-auth-token-code-verifier'), null, 'x'), false);
	assert.equal(change(dev, 'not json', null), false);
	assert.equal(change(supabase, null, JSON.stringify({ access_token: 'garbage', user: { id: 'u1' } })), false);
});

test('switching to another Supabase account is a change', () => {
	assert.equal(change(supabase, supabaseSession('u1', 'aal2', ['totp']), supabaseSession('u2', 'aal2', ['totp'])), true);
});
