import assert from 'node:assert/strict';
import { browserSession } from './helpers/browser.mjs';
import { totp } from './helpers/totp.mjs';

const baseUrl = process.env.TEST_URL ?? 'http://localhost:4321';
const issuer = process.env.DEV_ISSUER_URL ?? 'http://localhost:9999';
const api = process.env.API_URL ?? 'http://localhost:8080';
const customer = process.env.DEV_EMAIL ?? 'dev@example.com';
const admin = process.env.ADMIN_EMAIL ?? 'admin@example.com';
const browser = browserSession(`storefront-staff-${process.pid}`);
const wait = (condition) => browser('wait', '--fn', condition);
const check = (source) => browser('eval', `(() => { ${source} })()`);
const read = (expression) => JSON.parse(browser('eval', expression).trim());
const heading = (text) => `document.querySelector('#staff-content h2')?.textContent === '${text}'`;
const refused = `location.pathname === '/staff/' && ${heading('Staff sign-in required')} && document.querySelector('.staff-nav').hidden`;
const tab = (name) => browser('click', `.staff-nav a[href='#${name}']`);
const saved = () => wait("!document.querySelector('#staff-demo').dataset.saving");
const badge = (text) => wait(`document.querySelector('#staff-content .staff-badge')?.textContent === '${text}'`);
const confirm = () => browser('click', '#staff-confirm-submit');

async function staffApi(method, token, init = {}) {
	const response = await fetch(`${api}/v1/staff/data`, { method, ...init, headers: { Authorization: `Bearer ${token}`, ...init.headers } });
	return { status: response.status, body: await response.json() };
}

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
	const token = read('JSON.parse(localStorage.getItem("comp3500.dev-session")).accessToken');
	assert.equal((await staffApi('DELETE', token)).status, 200);
	browser('reload');
	wait(heading('Overview'));

	tab('orders');
	wait(heading('Orders'));
	browser('click', 'a[href="#orders/SO-1046"]');
	wait(heading('Order #SO-1046'));
	for (const [width, height] of [[1366, 900], [320, 720]]) {
		browser('set', 'viewport', String(width), String(height));
		for (const trigger of ["[data-action='cancel']", '#staff-reset']) {
			browser('click', trigger);
			wait("document.querySelector('#staff-confirm:modal')");
			check(`
				const area = document.querySelector('#staff-confirm').getBoundingClientRect();
				const box = document.querySelector('#staff-confirm .modal-box').getBoundingClientRect();
				const gaps = [box.left - area.left, area.right - box.right, box.top - area.top, area.bottom - box.bottom];
				if (Math.abs(gaps[0] - gaps[1]) > 1 || Math.abs(gaps[2] - gaps[3]) > 1 || Math.min(...gaps) < 16) {
					throw Error(${JSON.stringify(`${trigger} at ${width} × ${height} has uneven or insufficient dialog margins: `)} + gaps.join(', '));
				}
			`);
			browser('press', 'Escape');
			wait("!document.querySelector('#staff-confirm').open");
		}
	}
	console.log('Cancel order and Reset sample data are centered on desktop and mobile.');
	browser('set', 'viewport', '1366', '900');

	browser('open', `${baseUrl}/staff/#orders/SO-1048`);
	badge('To reserve');
	browser('focus', "[data-action='reserve']");
	browser('press', 'Enter');
	wait("document.querySelector('#staff-confirm').open");
	confirm();
	badge('To pick');
	saved();
	const stored = (await staffApi('GET', token)).body;
	assert.equal(stored.data.orders.find((order) => order.id === 'SO-1048').state.status, 'reserved', 'the reservation reached the database');
	browser('reload');
	badge('To pick');

	const movedPart = '.staff-movement-table a[href="#inventory/samsung-990-pro-2-tb"]';
	const movementPhoto = `${movedPart} img`;
	const photoElement = `document.querySelector(${JSON.stringify(movementPhoto)})`;
	browser('set', 'viewport', '1366', '900');
	tab('movements');
	wait(heading('Stock movements'));
	wait(`${photoElement}?.naturalWidth > 0`);
	assert.deepEqual(read(`[${photoElement}.offsetWidth, ${photoElement}.offsetHeight]`), [40, 40]);
	browser('click', movementPhoto);
	wait(`location.hash === '#inventory/samsung-990-pro-2-tb' && ${heading('Samsung 990 PRO 2 TB')}`);

	browser('back');
	wait(heading('Stock movements'));
	browser('set', 'viewport', '390', '844');
	wait(`!${photoElement}.checkVisibility()`);
	check(`
		const part = document.querySelector(${JSON.stringify(movedPart)});
		if (!part.querySelector('.staff-link').checkVisibility()) throw Error('The part name is hidden on mobile');
		if (!part.querySelector('.staff-id').checkVisibility()) throw Error('The part code is hidden on mobile');
	`);
	browser('click', `${movedPart} .staff-link`);
	wait(heading('Samsung 990 PRO 2 TB'));
	console.log('Stock movements shows a 40 px photo on desktop and a linked name and code on narrow screens.');

	browser('set', 'viewport', '1366', '900');
	browser('open', `${baseUrl}/staff/#orders/SO-1048`);
	badge('To pick');

	const elsewhere = structuredClone(stored.data);
	elsewhere.stock[0].onHand += 5;
	const changed = await staffApi('PUT', token, { body: JSON.stringify({ data: elsewhere }), headers: { 'Content-Type': 'application/json', 'If-Match': `"${stored.version}"` } });
	assert.equal(changed.status, 200);
	browser('fill', "textarea[name='note']", 'Written over a newer version');
	browser('click', "[data-action='add-note'] button");
	wait("document.querySelector('#staff-announcement').textContent.startsWith('Someone else saved first')");
	check("if (document.querySelector('#staff-content').textContent.includes('Written over a newer version')) throw Error('The refused note is still shown');");
	assert.equal((await staffApi('GET', token)).body.data.stock[0].onHand, elsewhere.stock[0].onHand, 'the other change survived');

	browser('click', '#staff-reset');
	confirm();
	wait("document.querySelector('#staff-announcement').textContent === 'Sample data restored.'");
	badge('To reserve');

	browser('open', `${baseUrl}/staff/`);
	wait(heading('Overview'));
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
	wait("location.hash === '#orders' && document.querySelectorAll('.staff-orders tbody tr').length === 3");

	tab('inventory');
	wait(heading('Inventory'));
	browser('fill', ".staff-filters input[name='q']", '990pro');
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
