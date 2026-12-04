import assert from 'node:assert/strict';
import { browserSession } from './helpers/browser.mjs';
import { totp } from './helpers/totp.mjs';

const site = process.env.TEST_URL ?? 'http://localhost:4321';
const api = process.env.API_URL ?? 'http://localhost:8080';
const issuer = process.env.DEV_ISSUER_URL ?? 'http://localhost:9999';
const email = process.env.DEV_EMAIL ?? 'dev@example.com';
const stranger = 'not-on-the-list@example.com';

process.env.AGENT_BROWSER_NO_AUTO_DIALOG = '1';

const deviceA = browserSession(`storefront-sync-a-${process.pid}`);
const deviceB = browserSession(`storefront-sync-b-${process.pid}`);
const read = (device, expression) => JSON.parse(device('eval', expression).trim());

async function forgetAuthenticator() {
	const login = await fetch(`${issuer}/dev/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
	assert.equal(login.status, 200, `the dev issuer must list ${email}`);
	const reset = await fetch(`${issuer}/dev/mfa`, { method: 'DELETE', headers: { Authorization: `Bearer ${(await login.json()).access_token}` } });
	assert.equal(reset.status, 204);
}

async function serverState(bearer) {
	const response = await fetch(`${api}/v1/state`, { headers: { Authorization: `Bearer ${bearer}` } });
	assert.equal(response.status, 200);
	return response.json();
}

function signIn(device, address) {
	device('open', `${site}/login/`);
	device('wait', '--fn', 'document.querySelector("#dev-form")');
	device('fill', '#dev-email', address);
	device('click', '#dev-form button[type="submit"]');
}

function completeSecondFactor(device, knownSecret, steps = 0) {
	device('wait', '--fn', 'document.querySelector("#mfa-panel:not([hidden])")');
	const secret = knownSecret ?? read(device, 'document.querySelector("#mfa-secret").textContent');
	device('fill', '#mfa-code', totp(secret, { steps }));
	device('click', '#mfa-form button[type="submit"]');
	return secret;
}

const builderReady = (device) => device('wait', '--fn', 'document.querySelector("#custom-build:not([inert])")');
const total = (device) => read(device, 'document.querySelector("#build-total").textContent');

await forgetAuthenticator();
let bearer;

try {
	signIn(deviceA, stranger);
	deviceA('wait', '--fn', 'document.querySelector("#auth-status").textContent.includes("not on the local allow-list")');
	console.log('An email that is not on the allow-list is refused.');

	deviceA('fill', '#dev-email', email);
	deviceA('click', '#dev-form button[type="submit"]');
	deviceA('wait', '--fn', 'document.querySelector("#mfa-setup:not([hidden])")');
	assert.equal(read(deviceA, 'localStorage.getItem("comp3500.dev-session")'), null, 'before the code the device is not signed in');
	const secret = completeSecondFactor(deviceA);
	deviceA('wait', '--fn', 'document.querySelector("#dev-user").textContent.includes("Signed in locally")');
	console.log('Device A sets up an authenticator and signs in with its code.');
	bearer = read(deviceA, 'JSON.parse(localStorage.getItem("comp3500.dev-session")).accessToken');
	await fetch(`${api}/v1/me`, { method: 'DELETE', headers: { Authorization: `Bearer ${bearer}` } });
	deviceA('open', `${site}/build/`);
	builderReady(deviceA);
	deviceA('eval', 'document.querySelector("[data-results=processors] [data-part=ryzen-5-7600]").click()');
	deviceA('wait', '--fn', 'document.querySelector("#build-total").textContent === "HK$ 1,399"');

	let saved;
	for (let attempt = 0; attempt < 20 && !saved; attempt++) {
		const body = await serverState(bearer);
		if (body.version > 0 && JSON.stringify(body.state).includes('ryzen-5-7600')) saved = body;
		else await Bun.sleep(250);
	}
	assert.ok(saved, 'the build must reach the server');
	console.log(`Device A saved to the account (version ${saved.version}).`);

	signIn(deviceB, email.toUpperCase());
	deviceB('wait', '--fn', 'document.querySelector("#mfa-panel:not([hidden])")');
	assert.equal(read(deviceB, 'document.querySelector("#mfa-setup").hidden'), true, 'a returning user is not asked to enrol again');
	completeSecondFactor(deviceB, secret, 1);
	deviceB('wait', '--fn', 'document.querySelector("#dev-user").textContent.includes("Signed in locally")');
	deviceB('open', `${site}/build/`);
	builderReady(deviceB);
	deviceB('wait', '--fn', 'document.querySelector("#build-total").textContent === "HK$ 1,399"');
	assert.equal(total(deviceB), 'HK$ 1,399');
	assert.equal(read(deviceB, 'document.querySelector("#build-selected").textContent'), '1 of 8 selected');
	console.log('A second device signs in and sees the same build.');

	deviceA('open', `${site}/login/`);
	deviceA('wait', '--fn', '!document.querySelector("#dev-account").hidden');
	assert.equal(read(deviceA, 'document.querySelector("#dev-clear-builds").getBoundingClientRect().top >= document.querySelector("#dev-sign-out").getBoundingClientRect().bottom'), true, 'the clear action sits apart from Sign out');
	deviceA('click', '#dev-clear-builds');
	assert.match(deviceA('dialog', 'status'), /Clear all synced builds/);
	deviceA('dialog', 'dismiss');
	assert.deepEqual(await serverState(bearer), saved);

	deviceA('click', '#dev-clear-builds');
	assert.match(deviceA('dialog', 'status'), /Clear all synced builds/);
	deviceA('dialog', 'accept');
	deviceA('wait', '--fn', 'document.querySelector("#auth-status").textContent === "All synced builds have been cleared."');
	const cleared = { version: saved.version + 1, state: null };
	assert.deepEqual(await serverState(bearer), cleared);

	deviceB('open', `${site}/build/`);
	builderReady(deviceB);
	assert.equal(read(deviceB, 'document.querySelector("#build-selected").textContent'), '0 of 8 selected');
	assert.deepEqual(await serverState(bearer), cleared);
	console.log('Cancelling preserves the account build. Confirming clears it and the second device does not upload its old copy.');

	deviceB('eval', 'document.querySelector("[data-results=processors] [data-part=ryzen-5-7600]").click()');
	deviceB('wait', '--fn', 'document.querySelector("#build-total").textContent === "HK$ 1,399" && document.querySelector("#build-save-status").textContent === ""');
	const rebuilt = await serverState(bearer);
	assert.equal(rebuilt.version, cleared.version + 1);
	assert.deepEqual(rebuilt.state.builds[0].parts, saved.state.builds[0].parts);

	deviceB('open', `${site}/login/`);
	deviceB('wait', '--fn', 'document.querySelector("#dev-sign-out")');
	deviceB('click', '#dev-sign-out');
	deviceB('wait', '--fn', '!localStorage.getItem("comp3500.dev-session")');
	deviceB('open', `${site}/build/`);
	builderReady(deviceB);
	assert.equal(total(deviceB), 'HK$ 1,399', 'signing out keeps the local copy');
	console.log('After signing out the device keeps its local copy.');
	console.log('Sync passed.');
} finally {
	await forgetAuthenticator();
	if (bearer) await fetch(`${api}/v1/me`, { method: 'DELETE', headers: { Authorization: `Bearer ${bearer}` } });
	for (const device of [deviceA, deviceB]) {
		try { device('close'); } catch { }
	}
}
