import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { devLogin, devLogout, devSecondFactor, devSession } from '../src/lib/dev-auth.ts';

const issuer = 'http://issuer.test';
const realFetch = globalThis.fetch;
let requests;
let reply;

beforeEach(() => {
	const store = new Map();
	globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
	requests = [];
	globalThis.fetch = async (url, init) => {
		requests.push({ url: String(url), method: init.method, auth: init.headers.Authorization, body: init.body });
		const answer = reply(String(url));
		return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200, headers: { 'Content-Type': 'application/json' } });
	};
});
afterEach(() => { globalThis.fetch = realFetch; });

const token = { access_token: 'first-token', token_type: 'bearer', expires_in: 3600, mfa: { enrolled: false } };
const verified = { access_token: 'second-token', token_type: 'bearer', expires_in: 3600, mfa: { enrolled: true } };

test('the first sign-in step gives a pending first factor and stores no session', async () => {
	reply = () => ({ body: token });
	const first = await devLogin(issuer, ` ${'me@example.com'.toUpperCase()} `);
	assert.deepEqual(first, { token: 'first-token', email: 'me@example.com', enrolled: false });
	assert.equal(devSession(), null, 'being half signed in must not look signed in');
	assert.equal(requests[0].url, `${issuer}/dev/login`);
});

test('an email that is not listed gets a plain message', async () => {
	reply = () => ({ status: 403, body: { error: 'not_allowed' } });
	await assert.rejects(devLogin(issuer, 'x@example.com'), /not on the local allow-list/);
});

test('a new user gets a secret to enrol and a signed-in session only after the code', async () => {
	reply = (url) => (url.endsWith('/dev/mfa/enroll') ? { body: { secret: 'ABCDEFGH', otpauth_uri: 'otpauth://totp/x?secret=ABCDEFGH' } } : { body: verified });
	const factor = await devSecondFactor(issuer, { token: 'first-token', email: 'me@example.com', enrolled: false });
	const { qrCode, ...setup } = factor.setup;
	assert.deepEqual(setup, { secret: 'ABCDEFGH', uri: 'otpauth://totp/x?secret=ABCDEFGH' });
	assert.match(qrCode, /^data:image\/svg\+xml/, 'the setup carries a QR image the page can show');
	assert.match(decodeURIComponent(qrCode), /<svg[\s\S]*<\/svg>/);
	assert.equal(requests[0].auth, 'Bearer first-token');
	assert.equal(devSession(), null);

	await factor.verify('123456');
	assert.equal(requests[1].url, `${issuer}/dev/mfa/verify`);
	assert.equal(requests[1].auth, 'Bearer first-token');
	assert.deepEqual(JSON.parse(requests[1].body), { code: '123456' });
	const session = devSession();
	assert.equal(session.accessToken, 'second-token');
	assert.equal(session.email, 'me@example.com');
});

test('a returning user is not asked to enrol again', async () => {
	reply = () => ({ body: verified });
	const factor = await devSecondFactor(issuer, { token: 'first-token', email: 'me@example.com', enrolled: true });
	assert.equal(factor.setup, undefined);
	assert.equal(requests.length, 0);
	await factor.verify('654321');
	assert.equal(devSession().accessToken, 'second-token');
});

test('a wrong code explains itself and leaves the user signed out', async () => {
	reply = () => ({ status: 401, body: { error: 'invalid_code' } });
	const factor = await devSecondFactor(issuer, { token: 'first-token', email: 'me@example.com', enrolled: true });
	await assert.rejects(factor.verify('000000'), /That code is not valid/);
	assert.equal(devSession(), null);
});

test('other failures name the status', async () => {
	reply = () => ({ status: 500, body: {} });
	const factor = await devSecondFactor(issuer, { token: 'first-token', email: 'me@example.com', enrolled: true });
	await assert.rejects(factor.verify('000000'), /500/);
	reply = () => ({ status: 409, body: { error: 'already_enrolled' } });
	await assert.rejects(devSecondFactor(issuer, { token: 't', email: 'e', enrolled: false }), /409/);
});

test('signing out forgets the session', async () => {
	reply = () => ({ body: verified });
	const factor = await devSecondFactor(issuer, { token: 'first-token', email: 'me@example.com', enrolled: true });
	await factor.verify('654321');
	devLogout();
	assert.equal(devSession(), null);
});

test('the QR image is made from the authenticator link and differs when the link does', async () => {
	reply = (url) => (url.endsWith('/dev/mfa/enroll') ? { body: { secret: 'S', otpauth_uri: 'otpauth://totp/a?secret=AAAA' } } : { body: verified });
	const one = (await devSecondFactor(issuer, { token: 't', email: 'e', enrolled: false })).setup.qrCode;
	const again = (await devSecondFactor(issuer, { token: 't', email: 'e', enrolled: false })).setup.qrCode;
	reply = (url) => (url.endsWith('/dev/mfa/enroll') ? { body: { secret: 'S', otpauth_uri: 'otpauth://totp/b?secret=BBBB' } } : { body: verified });
	const other = (await devSecondFactor(issuer, { token: 't', email: 'e', enrolled: false })).setup.qrCode;
	assert.equal(one, again);
	assert.notEqual(one, other);
});
