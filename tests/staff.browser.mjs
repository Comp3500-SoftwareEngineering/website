import assert from 'node:assert/strict';
import { browserSession } from './helpers/browser.mjs';
import { totp } from './helpers/totp.mjs';

const baseUrl = process.env.TEST_URL ?? 'http://localhost:4321';
const issuer = process.env.DEV_ISSUER_URL ?? 'http://localhost:9999';
const customer = process.env.DEV_EMAIL ?? 'dev@example.com';
const admin = process.env.ADMIN_EMAIL ?? 'admin@example.com';
const browser = browserSession(`storefront-staff-${process.pid}`);
const wait = (condition) => browser('wait', '--fn', condition);
const check = (source) => browser('eval', `(() => { ${source} })()`);
const read = (expression) => JSON.parse(browser('eval', expression).trim());
const heading = (text) => `document.querySelector('#staff-content h2')?.textContent === '${text}'`;
const refused = `location.pathname === '/staff/' && ${heading('Staff sign-in required')} && document.querySelector('.staff-nav').hidden`;
const tab = (name) => browser('click', `.staff-nav a[href='#${name}']`);

async function forgetAuthenticator(email) {
	const login = await fetch(`${issuer}/dev/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
	assert.equal(login.status, 200, `the dev issuer must list ${email}`);
	const reset = await fetch(`${issuer}/dev/mfa`, { method: 'DELETE', headers: { Authorization: `Bearer ${(await login.json()).access_token}` } });
	assert.equal(reset.status, 204);
}

function signIn(email) {
	browser('open', `${baseUrl}/login/`);
	wait('document.querySelector("#dev-form") && !document.querySelector("#dev-form").hidden');
	browser('fill', '#dev-email', email);
	browser('click', '#dev-form button[type="submit"]');
	wait('document.querySelector("#mfa-setup:not([hidden])")');
	const secret = read('document.querySelector("#mfa-secret").textContent');
	browser('fill', '#mfa-code', totp(secret));
	browser('click', '#mfa-form button[type="submit"]');
}

await forgetAuthenticator(customer);
await forgetAuthenticator(admin);

try {
	browser('open', `${baseUrl}/staff/`);
	wait(refused);
	check("if (document.querySelector('[data-role]')) throw Error('The demo role buttons are still there');");

	signIn(customer);
	wait('document.querySelector("#dev-user").textContent.includes("Signed in locally")');
	browser('wait', '800');
	check(`
		if (location.pathname !== '/login/') throw Error('A customer was sent to ' + location.pathname);
		if (document.querySelector('a[href="/staff/"]')?.checkVisibility()) throw Error('A customer sees the staff link');
	`);
	browser('open', `${baseUrl}/staff/`);
	wait(refused);
	browser('open', `${baseUrl}/login/`);
	browser('click', '#dev-sign-out');

	signIn(admin);
	wait(`location.pathname === '/staff/' && ${heading('Overview')}`);
	check('window.probe = document;');

	tab('orders');
	wait(heading('Orders'));
	tab('inventory');
	wait(heading('Inventory'));
	browser('back');
	wait(`location.hash === '#orders' && ${heading('Orders')}`);
	browser('forward');
	wait(`location.hash === '#inventory' && ${heading('Inventory')}`);

	browser('click', "header nav a[href='/build/']");
	wait("location.pathname === '/build/' && !!document.querySelector('#custom-build')");
	browser('back');
	wait(`location.pathname === '/staff/' && !document.querySelector('#custom-build') && ${heading('Inventory')}`);

	tab('orders');
	wait(heading('Orders'));
	browser('fill', ".staff-filters input[name='q']", 'adrian');
	browser('click', '.staff-filters button');
	wait("location.hash === '#orders?q=adrian' && document.querySelectorAll('.staff-orders tbody tr').length === 1");
	browser('back');
	wait("location.hash === '#orders' && document.querySelectorAll('.staff-orders tbody tr').length === 5");

	tab('inventory');
	wait(heading('Inventory'));
	browser('fill', ".staff-filters input[name='q']", 'rtx4070');
	browser('click', '.staff-filters button');
	wait("document.querySelectorAll('.staff-stock tbody tr').length === 1");

	browser('click', '#site-search');
	wait("document.querySelector('dialog#search-modal')?.open === true");
	browser('fill', '#search-modal-input', 'ryzen');
	browser('press', 'Enter');
	wait("location.pathname === '/products/' && !document.querySelector('#staff-demo')");
	browser('back');
	wait("location.pathname === '/staff/' && !!document.querySelector('#staff-demo') && !document.querySelector('#result-count')");
	check(`
		if (document.documentElement.scrollWidth > innerWidth) throw Error('Staff page overflows');
		if (window.probe !== document) throw Error('Full-page reload');
	`);

	browser('click', "header nav a[href='/login/']");
	wait('document.querySelector("#dev-account") && !document.querySelector("#dev-account").hidden');
	browser('wait', '800');
	check(`
		if (location.pathname !== '/login/') throw Error('Visiting the sign-in page again bounced to ' + location.pathname);
		if (!document.querySelector('#dev-account a[href="/staff/"]')?.checkVisibility()) throw Error('Staff have no link back to the portal');
	`);
	browser('click', '#dev-sign-out');
	browser('open', `${baseUrl}/staff/`);
	wait(refused);

	console.log('Staff portal passed: only staff reach it, signing in lands there once, and history still works.');
} finally {
	await forgetAuthenticator(customer);
	await forgetAuthenticator(admin);
	browser('close');
}
