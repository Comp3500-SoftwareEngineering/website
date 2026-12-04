import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { browserSession } from './helpers/browser.mjs';
import { totp } from './helpers/totp.mjs';

const site = process.env.TEST_URL ?? 'http://localhost:4321';
const customer = browserSession(`orders-customer-${process.pid}`);
const admin = browserSession(`orders-admin-${process.pid}`);
const evidence = process.env.ORDER_EVIDENCE_DIR;

function capture(browser, step) {
	if (!evidence) return;
	mkdirSync(evidence, { recursive: true });
	browser('screenshot', join(evidence, `${step}.png`));
}

function signIn(browser, email) {
	browser('open', `${site}/login/`);
	browser('wait', '--fn', 'document.querySelector("#dev-form")?.checkVisibility()');
	browser('fill', '#dev-email', email);
	browser('click', '#dev-form button[type="submit"]');
	browser('wait', '--fn', 'document.querySelector("#mfa-setup")?.checkVisibility()');
	const secret = JSON.parse(browser('eval', 'document.querySelector("#mfa-secret").textContent'));
	browser('fill', '#mfa-code', totp(secret));
	browser('click', '#mfa-form button[type="submit"]');
}

try {
	customer('open', `${site}/orders/`);
	customer('wait', '--fn', 'document.querySelector("#orders-login")?.checkVisibility()');
	signIn(customer, process.env.DEV_EMAIL ?? 'dev@example.com');
	customer('wait', '--fn', 'document.querySelector("#dev-account")?.checkVisibility()');
	customer('click', "header nav a[href='/build/']");
	customer('wait', '--fn', 'document.querySelector("#custom-build:not([inert])")');
	customer('set', 'viewport', '390', '844');
	customer('select', '#picker-slot', 'processors');
	customer('click', '[data-results="processors"] [data-part="ryzen-5-7600"]');
	customer('wait', '--fn', 'document.querySelector("#build-total")?.textContent === "HK$ 1,399"');
	customer('click', '#build-next');
	customer('wait', '--fn', 'document.querySelector("#place-order")?.checkVisibility() && !document.querySelector("#place-order").disabled');
	customer('mouse', 'move', '0', '0');
	customer('wait', '--fn', `(() => {
		const checkout = getComputedStyle(document.querySelector('#place-order'));
		const summaryAction = getComputedStyle(document.querySelector('#build-next'));
		return checkout.backgroundColor === summaryAction.backgroundColor && checkout.color === summaryAction.color;
	})()`);
	capture(customer, '01-build-summary');
	customer('click', '#place-order');
	customer('wait', '--fn', 'document.querySelector("#place-order-status")?.textContent.includes(" placed.")');
	const confirmation = customer('get', 'text', '#place-order-status');
	const id = confirmation.match(/ORD-[a-f0-9]{32}/)?.[0];
	assert.ok(id, confirmation);
	assert.match(confirmation, /HK\$ 1,399/);
	assert.equal(customer('eval', 'document.querySelector("#place-order").disabled').trim(), 'true');
	capture(customer, '02-confirmation');

	const detailsVisible = 'document.querySelector("#order-details")?.checkVisibility()';
	customer('click', '#place-order-view');
	customer('wait', '--fn', detailsVisible);
	assert.equal(JSON.parse(customer('eval', 'new URLSearchParams(location.search).get("id")')), id);
	const customerDetails = customer('get', 'text', '#order-details');
	assert.match(customerDetails, /Ryzen 5 7600/);
	assert.match(customerDetails, /1 × HK\$ 1,399/);
	assert.match(customerDetails, /Order total\s+HK\$ 1,399/);
	assert.match(customerDetails, /Pending/);
	customer('wait', '--fn', 'document.querySelector("#order-items img")?.naturalWidth > 0');
	assert.match(JSON.parse(customer('eval', 'document.querySelector("#order-items img").getAttribute("src")')), /ryzen-5-7600\.webp$/);
	assert.equal(customer('eval', 'document.documentElement.scrollWidth <= innerWidth').trim(), 'true');
	assert.equal(customer('eval', `(() => {
		const rows = document.querySelectorAll('#order-details :is(.order-detail-header, h2, li, .order-total)');
		return new Set(Array.from(rows, (row) => getComputedStyle(row).paddingInlineStart)).size === 1;
	})()`).trim(), 'true', 'the detail header, heading, items and total share one inset');
	capture(customer, '02a-customer-details');
	customer('network', 'route', '**/v1/orders', '--abort');
	customer('click', '#orders-back');
	customer('wait', '--fn', 'document.querySelector("#orders-retry")?.checkVisibility()');
	customer('network', 'unroute', '**/v1/orders');
	customer('click', '#orders-retry');
	const customerOrderLink = `#orders-list a[href="/orders/?id=${id}"]`;
	const customerOrderVisible = `document.querySelector(${JSON.stringify(customerOrderLink)})?.checkVisibility()`;
	customer('wait', '--fn', customerOrderVisible);
	customer('wait', '--fn', `document.querySelector(${JSON.stringify(`${customerOrderLink} img`)})?.naturalWidth > 0`);
	assert.match(customer('get', 'text', customerOrderLink), /Ryzen 5 7600/);
	capture(customer, '02b-customer-history');
	customer('set', 'viewport', '320', '844');
	assert.equal(customer('eval', 'document.documentElement.scrollWidth <= innerWidth').trim(), 'true');
	customer('click', '.ac-menu-toggle');
	customer('click', 'header nav a[href="/login/"]');
	customer('wait', '--fn', 'document.querySelector("#dev-account")?.checkVisibility()');
	customer('click', '#dev-account a[href="/orders/"]');
	customer('wait', '--fn', customerOrderVisible);
	customer('click', customerOrderLink);
	customer('wait', '--fn', detailsVisible);

	signIn(admin, process.env.ADMIN_EMAIL ?? 'admin@example.com');
	admin('wait', '--fn', "location.pathname === '/staff/' && document.querySelector('.staff-nav')?.checkVisibility()");
	const row = `a[href="#customer-orders/${id}"]`;
	const visible = `document.querySelector(${JSON.stringify(row)})?.checkVisibility()`;
	const recent = '#staff-recent-orders';
	admin('wait', '--fn', `document.querySelector(${JSON.stringify(`${recent} tbody tr:first-child ${row}`)})?.checkVisibility()`);
	assert.match(admin('get', 'text', `${recent} tbody tr:first-child`), /HK\$ 1,399/);
	capture(admin, '03-overview');
	admin('click', `${recent} ${row}`);
	const detailHeading = `document.querySelector('#staff-content h2')?.textContent === 'Order ${id}'`;
	admin('wait', '--fn', detailHeading);
	admin('back');
	admin('wait', '--fn', `document.querySelector(${JSON.stringify(`${recent} ${row}`)})?.checkVisibility()`);
	admin('click', 'section[aria-labelledby="staff-recent-orders-title"] a[href="#customer-orders"]');
	admin('wait', '--fn', visible);
	capture(admin, '03-orders-list');
	const hitsLink = `(() => { const a = document.querySelector(${JSON.stringify(row)}); const r = a.getBoundingClientRect(); return a.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) && r.height < 30; })()`;
	assert.equal(admin('eval', hitsLink).trim(), 'true', 'the order number is one line that can be clicked in its middle');
	admin('set', 'viewport', '390', '844');
	admin('wait', '--fn', visible);
	assert.equal(admin('eval', hitsLink).trim(), 'true', 'the order number is one line on a phone');
	assert.equal(admin('eval', `document.querySelector('#staff-content .staff-badge').getBoundingClientRect().height < 40 && document.documentElement.scrollWidth <= innerWidth`).trim(), 'true', 'the status stays whole and the page does not scroll sideways');
	admin('set', 'viewport', '1366', '900');
	admin('reload');
	admin('wait', '--fn', visible);
	admin('click', row);
	admin('wait', '--fn', detailHeading);
	const details = admin('get', 'text', '#staff-content');
	assert.match(details, /Ryzen 5 7600/);
	assert.match(details, /HK\$ 1,399/);
	assert.match(details, /Pending/);
	assert.match(details, /Customer ID/);
	const orderDetailStyles = `JSON.stringify([
		getComputedStyle(document.querySelector('#staff-content h2')).fontFamily,
		getComputedStyle(document.querySelector('#staff-content h2')).fontSize,
		getComputedStyle(document.querySelector('#staff-content .staff-parts li')).backgroundColor,
	])`;
	const customerOrderStyles = admin('eval', orderDetailStyles);
	capture(admin, '04-order-details');
	admin('click', '.staff-nav a[href="#orders"]');
	admin('click', '#staff-content a[href="#orders/SO-1048"]');
	admin('wait', '--fn', 'document.querySelector("#staff-content h2")?.textContent.includes("SO-1048")');
	assert.equal(admin('eval', orderDetailStyles), customerOrderStyles, 'sample and customer order details share heading typography and part-row backgrounds');
	admin('set', 'viewport', '390', '844');
	admin('click', '.staff-nav a[href="#customer-orders"]');
	admin('click', row);
	admin('wait', '--fn', detailHeading);
	assert.equal(admin('eval', 'document.querySelector("#staff-content h2").scrollWidth <= document.querySelector("#staff-content").clientWidth').trim(), 'true', 'the full customer order number fits the staff detail view on a phone');
	capture(admin, '04a-order-details-phone');
	admin('click', '[data-action="cancel-live-order"]');
	admin('wait', '--fn', 'document.querySelector("#staff-confirm")?.open');
	admin('click', '#staff-confirm-submit');
	admin('wait', '--fn', 'document.querySelector("#staff-content .staff-badge")?.textContent === "Cancelled"');
	admin('reload');
	admin('wait', '--fn', 'document.querySelector("#staff-content .staff-badge")?.textContent === "Cancelled"');
	capture(admin, '05-cancelled-after-refresh');
	customer('reload');
	customer('wait', '--fn', 'document.querySelector("#order-details:not([hidden]) [data-order-status]")?.textContent === "Cancelled"');
	capture(customer, '06-customer-cancelled-after-refresh');
	const remove = '[data-action="delete-live-order"]';
	admin('open', `${site}/staff/#customer-orders/${id}`);
	admin('wait', '--fn', `document.querySelector('${remove}')?.checkVisibility()`);
	admin('click', remove);
	admin('wait', '--fn', 'document.querySelector("#staff-confirm")?.open');
	admin('click', '#staff-confirm-submit');
	admin('wait', '--fn', `location.hash === '#customer-orders' && document.querySelector('#staff-content h2')?.textContent === 'Customer orders'`);
	assert.equal(admin('eval', `document.querySelector(${JSON.stringify(row)}) === null`).trim(), 'true', 'the deleted order leaves the list');
	admin('wait', '--fn', 'document.body.textContent.includes("Order deleted.")');
	capture(admin, '07-deleted');
	customer('open', `${site}/build/?view=summary`);
	customer('wait', '--fn', 'document.querySelector("#place-order")?.checkVisibility()');
	customer('click', '#place-order');
	customer('wait', '--fn', '/ORD-[a-f0-9]{32}/.test(document.querySelector("#build-summary").textContent)');
	const second = JSON.parse(customer('eval', 'document.querySelector("#build-summary").textContent.match(/ORD-[a-f0-9]{32}/)[0]'));
	admin('open', `${site}/staff/#customer-orders/${second}`);
	admin('wait', '--fn', 'document.querySelector(\'[data-action="accept-live-order"]\')?.checkVisibility()');
	admin('click', '[data-action="accept-live-order"]');
	admin('wait', '--fn', 'document.querySelector("#staff-confirm")?.open');
	admin('click', '#staff-confirm-submit');
	admin('wait', '--fn', 'document.querySelector("#staff-content .staff-badge")?.textContent === "Accepted"');
	assert.equal(admin('eval', `document.querySelector('[data-action$="-live-order"]') === null`).trim(), 'true', 'an accepted order offers no further action');
	capture(admin, '08-accepted');
	customer('open', `${site}/orders/?id=${second}`);
	customer('wait', '--fn', 'document.querySelector("#order-details:not([hidden]) [data-order-status]")?.textContent === "Accepted"');
	admin('open', `${site}/orders/`);
	admin('wait', '--fn', `document.querySelector('#orders-list')?.checkVisibility() || document.querySelector('#orders-status')?.textContent.includes('placed any orders yet')`);
	assert.equal(admin('eval', `document.querySelector(${JSON.stringify(customerOrderLink)}) === null`).trim(), 'true');
	admin('open', `${site}/orders/?id=${id}`);
	admin('wait', '--fn', 'document.querySelector("#orders-status")?.textContent === "Order not found."');
	assert.equal(admin('eval', 'document.querySelector("#order-details").hidden').trim(), 'true');
	console.log(`Customer placed and viewed ${id}; admin cancelled it through the staff portal; customer saw the cancellation after refresh and the admin’s customer view hid the order.`);
} finally {
	customer('close');
	admin('close');
}
