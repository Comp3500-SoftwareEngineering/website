import assert from 'node:assert/strict';
import { browserSession } from './helpers/browser.mjs';

const site = process.env.TEST_URL ?? 'http://localhost:4321';
const api = process.env.API_URL ?? 'http://localhost:8080';
const issuer = process.env.DEV_ISSUER_URL ?? 'http://localhost:9999';
const email = process.env.DEV_EMAIL ?? 'dev@example.com';
const secondEmail = process.env.DEV_SECOND_EMAIL;
const stranger = 'not-on-the-list@example.com';

const deviceA = browserSession(`storefront-sync-a-${process.pid}`);
const deviceB = browserSession(`storefront-sync-b-${process.pid}`);
const read = (device, expression) => JSON.parse(device('eval', expression).trim());

async function token(address = email) {
	const response = await fetch(`${issuer}/dev/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: address }) });
	assert.equal(response.status, 200, `the dev issuer must list ${address}`);
	return (await response.json()).access_token;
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

const builderReady = (device) => device('wait', '--fn', 'document.querySelector("#custom-build:not([inert])")');
const total = (device) => read(device, 'document.querySelector("#build-total").textContent');

const bearer = await token();
await fetch(`${api}/v1/me`, { method: 'DELETE', headers: { Authorization: `Bearer ${bearer}` } });

try {
	signIn(deviceA, stranger);
	deviceA('wait', '--fn', 'document.querySelector("#auth-status").textContent.includes("not on the local allow-list")');
	console.log('An email that is not on the allow-list is refused.');

	deviceA('fill', '#dev-email', email);
	deviceA('click', '#dev-form button[type="submit"]');
	deviceA('wait', '--fn', 'document.querySelector("#dev-user").textContent.includes("Signed in locally")');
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
	deviceB('wait', '--fn', 'document.querySelector("#dev-user").textContent.includes("Signed in locally")');
	deviceB('open', `${site}/build/`);
	builderReady(deviceB);
	deviceB('wait', '--fn', 'document.querySelector("#build-total").textContent === "HK$ 1,399"');
	assert.equal(total(deviceB), 'HK$ 1,399');
	assert.equal(read(deviceB, 'document.querySelector("#build-selected").textContent'), '1 of 8 selected');
	console.log('A second device signs in and sees the same build.');

	deviceB('open', `${site}/login/`);
	deviceB('wait', '--fn', 'document.querySelector("#dev-sign-out")');
	deviceB('click', '#dev-sign-out');
	deviceB('open', `${site}/build/`);
	builderReady(deviceB);
	assert.equal(read(deviceB, 'document.querySelector("#build-selected").textContent'), '0 of 8 selected', 'signed-out visitors cannot see the account build');
	console.log('After signing out, the account build is no longer shown.');

	if (secondEmail) {
		const secondBearer = await token(secondEmail);
		const before = await serverState(secondBearer);
		assert.equal(before.version, 0, 'use a fresh second test account to check the first visit');
		signIn(deviceB, secondEmail);
		deviceB('wait', '--fn', 'document.querySelector("#dev-user").textContent.includes("Signed in locally")');
		deviceB('open', `${site}/build/`);
		builderReady(deviceB);
		assert.equal(read(deviceB, 'document.querySelector("#build-selected").textContent'), '0 of 8 selected');
		assert.deepEqual(await serverState(secondBearer), before, 'switching accounts must never upload the previous account’s build');
		console.log('The second account is unchanged after using the same browser.');
	}
	console.log('Sync passed.');
} finally {
	await fetch(`${api}/v1/me`, { method: 'DELETE', headers: { Authorization: `Bearer ${bearer}` } });
	for (const device of [deviceA, deviceB]) {
		try { device('close'); } catch { continue; }
	}
}
