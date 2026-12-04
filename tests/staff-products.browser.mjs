import assert from 'node:assert/strict';
import { browserSession } from './helpers/browser.mjs';
import { totp } from './helpers/totp.mjs';

const site = process.env.TEST_URL ?? 'http://localhost:4321';
const api = process.env.API_URL ?? 'http://localhost:8080';
const browser = browserSession(`staff-products-${process.pid}`);
const slug = `product-ui-test-${process.pid}`;
const name = `Product UI Test ${process.pid}`;
const row = `[data-product-slug='${slug}']`;
const wait = (condition) => browser('wait', '--fn', condition);
const fill = (field, value) => browser('fill', `[data-product-form] [name='${field}']`, value);
const submit = () => browser('click', 'form[data-product-form] button[type="submit"]');
const rowVisible = `document.querySelector("${row}")?.checkVisibility()`;
const readProduct = async () => {
	const response = await fetch(`${api}/v1/products`, { cache: 'no-store' });
	assert.equal(response.status, 200);
	return (await response.json()).products.find((product) => product.slug === slug);
};

function signIn(email) {
	browser('open', `${site}/login/`);
	wait('document.querySelector("#dev-form")?.checkVisibility()');
	browser('fill', '#dev-email', email);
	browser('click', '#dev-form button[type="submit"]');
	wait('document.querySelector("#mfa-setup")?.checkVisibility()');
	const secret = JSON.parse(browser('eval', 'document.querySelector("#mfa-secret").textContent'));
	browser('fill', '#mfa-code', totp(secret));
	browser('click', '#mfa-form button[type="submit"]');
	wait('document.querySelector(".staff-nav")?.checkVisibility()');
}

try {
	signIn(process.env.ADMIN_EMAIL ?? 'admin@example.com');
	browser('click', '.staff-nav a[href="#products"]');
	wait('document.querySelector("[data-product-action=add]")?.checkVisibility()');
	browser('set', 'viewport', '390', '844');
	browser('click', '[data-product-action=add]');
	fill('name', name);
	browser('select', '[data-product-form] select[name=category]', 'cases');
	fill('code', 'CASE / UI TEST');
	fill('supportedFormFactors', 'ATX, ATX');
	fill('price', '999');
	fill('spec', 'Mid tower');
	fill('specLabel', 'Size');
	fill('specValue', 'Mid tower');
	submit();
	wait('document.querySelector("[data-product-error]")?.textContent.includes("must not repeat")');
	assert.equal(JSON.parse(browser('eval', 'document.querySelector("[name=price]").value')), '999');
	assert.equal(await readProduct(), undefined);

	fill('supportedFormFactors', 'ATX, mATX');
	submit();
	wait(rowVisible);
	assert.deepEqual((await readProduct()).match.supportedFormFactors, ['ATX', 'mATX']);

	browser('click', `${row} [data-product-action=edit]`);
	fill('price', '1111');
	fill('specValue', 'Compact tower');
	submit();
	wait(`${rowVisible} && document.querySelector("${row}").textContent.includes("1,111")`);
	browser('reload');
	wait(`${rowVisible} && document.querySelector("${row}").textContent.includes("1,111")`);
	const updated = await readProduct();
	assert.deepEqual(updated.specifications, [['Size', 'Compact tower']]);
	assert.deepEqual(updated.match.supportedFormFactors, ['ATX', 'mATX']);

	browser('click', `${row} [data-product-action=delete]`);
	wait('document.querySelector("#staff-confirm:modal")');
	browser('press', 'Escape');
	wait('!document.querySelector("#staff-confirm").open');
	assert.ok(await readProduct());
	browser('click', `${row} [data-product-action=delete]`);
	browser('click', '#staff-confirm-submit');
	wait('document.querySelector("#staff-content [role=status]")?.textContent === "Product deleted."');
	browser('reload');
	wait('document.querySelector("[data-product-action=add]")?.checkVisibility()');
	assert.equal(browser('eval', `Boolean(document.querySelector("${row}"))`).trim(), 'false');
	assert.equal(await readProduct(), undefined);

	browser('click', '.staff-nav a[href="#overview"]');
	wait('document.querySelector("#staff-content h2")?.textContent === "Overview" && document.querySelector("#staff-reset")?.checkVisibility()');
	console.log('Product management passed: rejected input, create, edit, reload, dismissal and delete.');
	if (process.env.STAFF_EMAIL) {
		browser('open', `${site}/login/`);
		browser('click', '#dev-sign-out');
		signIn(process.env.STAFF_EMAIL);
		browser('open', `${site}/staff/#products`);
		wait('document.querySelector("#staff-content h2")?.textContent === "Administrator access required"');
		assert.equal(browser('eval', 'Boolean(document.querySelector(\'.staff-nav a[href="#products"]\'))').trim(), 'false');
		console.log('Staff accounts cannot open the Products screen, including by direct URL.');
	}
} finally {
	browser('close');
}
