import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browserSession } from './helpers/browser.mjs';
import { totp } from './helpers/totp.mjs';

const site = process.env.TEST_URL ?? 'http://localhost:4321';
const issuer = process.env.DEV_ISSUER_URL ?? 'http://localhost:9999';
const email = process.env.DEV_EMAIL ?? 'dev@example.com';

const device = browserSession(`storefront-mfa-${process.pid}`);
const read = (expression) => JSON.parse(device('eval', expression).trim());
const wait = (expression) => device('wait', '--fn', expression);
const stored = () => read('localStorage.getItem("comp3500.dev-session")');

async function forgetAuthenticator() {
	const login = await fetch(`${issuer}/dev/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
	assert.equal(login.status, 200, `the dev issuer must list ${email}`);
	const reset = await fetch(`${issuer}/dev/mfa`, { method: 'DELETE', headers: { Authorization: `Bearer ${(await login.json()).access_token}` } });
	assert.equal(reset.status, 204);
}

function startSignIn(openPage = true) {
	if (openPage) device('open', `${site}/login/`);
	wait('document.querySelector("#dev-form") && !document.querySelector("#dev-form").hidden');
	device('fill', '#dev-email', email);
	device('click', '#dev-form button[type="submit"]');
	wait('document.querySelector("#mfa-panel:not([hidden])")');
}

function scanQr(expected) {
	const scanner = Bun.which('zbarimg');
	if (!scanner) {
		console.log('zbarimg is not installed, so the QR code was shown but not scanned.');
		return;
	}
	const picture = join(mkdtempSync(join(tmpdir(), 'mfa-qr-')), 'login.png');
	device('screenshot', picture);
	const scan = Bun.spawnSync([scanner, '--quiet', '--raw', picture]);
	assert.equal(scan.exitCode, 0, `no QR code could be read from the screenshot: ${scan.stderr}`);
	assert.equal(scan.stdout.toString().trim(), expected, 'the QR code must carry exactly the authenticator link');
	console.log('The QR code was scanned and carries the authenticator link.');
}

function enterCode(code) {
	device('fill', '#mfa-code', code);
	device('click', '#mfa-form button[type="submit"]');
}

await forgetAuthenticator();
try {
	startSignIn();
	assert.equal(read('document.querySelector("#mfa-setup").hidden'), false, 'a new user is shown how to set up');
	const secret = read('document.querySelector("#mfa-secret").textContent');
	assert.match(secret, /^[A-Z2-7]{32}$/);
	assert.match(read('document.querySelector("#mfa-uri").href'), /^otpauth:\/\/totp\//);
	assert.equal(read('document.querySelector("#mfa-qr").hidden'), false, 'the QR code is shown');
	assert.match(read('document.querySelector("#mfa-qr").src'), /^data:image\/svg\+xml/);
	assert.equal(read('document.querySelector("#mfa-qr").naturalWidth > 0'), true, 'the browser could draw it');
	assert.match(read('document.querySelector("#mfa-intro").textContent'), /Scan the QR code/);
	scanQr(read('document.querySelector("#mfa-uri").href'));
	assert.equal(read('document.querySelector("#mfa-code").autocomplete'), 'one-time-code');
	assert.equal(stored(), null, 'before the code nobody is signed in');
	console.log('A new user sees the key, the authenticator link and an empty code field.');

	for (const width of [1280, 600, 390, 320]) {
		device('set', 'viewport', String(width), '800');
		const box = read(`(() => {
			const edge = (selector) => document.querySelector(selector).getBoundingClientRect();
			const card = edge('#login-card');
			const inner = { left: card.left + 32, right: card.right - 32 };
			return ['#mfa-code', '#mfa-form button[type="submit"]', '#mfa-secret', '#mfa-uri'].map((selector) => {
				const rect = edge(selector);
				return { selector, outLeft: Math.max(0, inner.left - rect.left), outRight: Math.max(0, rect.right - inner.right) };
			}).concat([{ selector: 'page', outLeft: 0, outRight: Math.max(0, document.documentElement.scrollWidth - innerWidth) }]);
		})()`);
		for (const { selector, outLeft, outRight } of box) {
			assert.ok(outLeft <= 1 && outRight <= 1, `${selector} sticks out of the card by ${outLeft}/${outRight}px at ${width}px wide`);
		}
	}
	device('set', 'viewport', '1280', '800');
	console.log('The second-factor screen fits inside the card from 1280 down to 320 px wide.');

	enterCode('000000');
	wait('document.querySelector("#auth-status").textContent.includes("not valid")');
	assert.equal(stored(), null);
	assert.equal(read('document.querySelector("#mfa-form button[type=submit]").disabled'), false, 'the user can try again');
	assert.equal(read('document.querySelector("#mfa-panel").hidden'), false);
	console.log('A wrong code is explained and nothing is signed in.');

	device('open', `${site}/login/`);
	wait('document.querySelector("#dev-form") && !document.querySelector("#dev-form").hidden');
	assert.equal(read('document.querySelector("#mfa-panel").hidden'), true, 'a reload drops the half-finished sign-in');
	assert.equal(stored(), null);
	console.log('Reloading mid-way starts over.');

	startSignIn();
	const secondSecret = read('document.querySelector("#mfa-secret").textContent');
	assert.notEqual(secondSecret, secret, 'an unconfirmed setup is replaced, not reused');
	device('click', '#mfa-cancel');
	wait('document.querySelector("#mfa-panel").hidden && !document.querySelector("#dev-form").hidden');
	assert.equal(stored(), null);
	console.log('Cancelling returns to the sign-in form.');

	startSignIn();
	const real = read('document.querySelector("#mfa-secret").textContent');
	const firstCode = totp(real);
	enterCode(firstCode);
	wait('document.querySelector("#dev-user").textContent.includes("Signed in locally")');
	assert.notEqual(stored(), null);
	assert.equal(read('document.querySelector("#mfa-panel").hidden'), true);
	console.log('The right code signs in.');

	device('click', '#dev-sign-out');
	wait('!document.querySelector("#dev-form").hidden');
	assert.equal(stored(), null);
	startSignIn(false);
	assert.equal(read('document.querySelector("#mfa-form button[type=submit]").disabled'), false, 'the Verify button is available without reloading');
	assert.equal(read('document.querySelector("#mfa-setup").hidden'), true, 'the second sign-in only asks for a code');
	enterCode(firstCode);
	wait('document.querySelector("#auth-status").textContent.includes("not valid")');
	assert.equal(stored(), null);
	console.log('A code that was already used is refused.');

	enterCode(totp(real, { steps: 1 }));
	wait('document.querySelector("#dev-user").textContent.includes("Signed in locally")');
	assert.notEqual(stored(), null);
	console.log('The next code signs in.');
	console.log('MFA passed.');
} finally {
	await forgetAuthenticator();
	try { device('close'); } catch { }
}
