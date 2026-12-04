import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browserSession } from './helpers/browser.mjs';
import { totp } from './helpers/totp.mjs';

const site = process.env.TEST_URL ?? 'http://localhost:4321';
const fixtures = mkdtempSync(join(tmpdir(), 'product-upload-'));
const imageA = join(fixtures, 'sample-blue.png');
const imageB = join(fixtures, 'sample-orange.png');
writeFileSync(imageA, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAAJElEQVR4nGPQyrpEU8QwasGoBaMWjFowasGoBaMWjFowNCwAAIcmMj30aY5hAAAAAElFTkSuQmCC', 'base64'));
writeFileSync(imageB, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAAJElEQVR4nGP4WSZDU8QwasGoBaMWjFowasGoBaMWjFowNCwAAOf5oT0gtfM0AAAAAElFTkSuQmCC', 'base64'));
const evidence = process.env.PRODUCT_IMAGE_EVIDENCE_DIR;
const screenshot = (name) => {
	if (!evidence) return;
	mkdirSync(evidence, { recursive: true });
	browser('screenshot', join(evidence, name));
};
const issuer = process.env.DEV_ISSUER_URL ?? 'http://localhost:9999';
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

async function signIn(email, opensPortal = true) {
	const login = await fetch(`${issuer}/dev/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
	assert.equal(login.status, 200);
	const reset = await fetch(`${issuer}/dev/mfa`, { method: 'DELETE', headers: { Authorization: `Bearer ${(await login.json()).access_token}` } });
	assert.equal(reset.status, 204);
	browser('open', `${site}/login/`);
	wait('document.querySelector("#dev-form")?.checkVisibility()');
	browser('fill', '#dev-email', email);
	browser('click', '#dev-form button[type="submit"]');
	wait('document.querySelector("#mfa-setup")?.checkVisibility()');
	const secret = JSON.parse(browser('eval', 'document.querySelector("#mfa-secret").textContent'));
	browser('fill', '#mfa-code', totp(secret));
	browser('click', '#mfa-form button[type="submit"]');
	wait(opensPortal ? 'document.querySelector(".staff-nav")?.checkVisibility()' : 'document.querySelector("#dev-account")?.checkVisibility()');
}

try {
	await signIn(process.env.ADMIN_EMAIL ?? 'admin@example.com');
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
	browser('upload', '[name=productImage]', imageA);
	fill('imageAlt', 'Synthetic blue test image');
	wait('document.querySelector("[data-image-preview]")?.src.startsWith("blob:") && document.querySelector("[data-image-preview]").naturalWidth === 32');
	assert.equal(browser('eval', 'document.querySelector("[data-image-name]").textContent').trim(), '"sample-blue.png"', 'the chosen file is named next to the button');
	assert.equal(browser('eval', 'document.querySelector("[name=productImage]").getBoundingClientRect().width <= 1').trim(), 'true', 'the native file field is replaced by a button');
	browser('scrollintoview', '[data-image-preview]');
	screenshot('01-selected-image.png');
	submit();
	wait(rowVisible);
	assert.deepEqual((await readProduct()).match.supportedFormFactors, ['ATX', 'mATX']);
	const uploaded = await readProduct();
	assert.equal(uploaded.imageAlt, 'Synthetic blue test image');
	assert.equal(uploaded.imageUploaded, true);
	const imageURL = (part) => `${api}/v1/products/${slug}/image/${part.image.split('/').pop()}`;
	assert.equal((await fetch(imageURL(uploaded))).headers.get('content-type'), 'image/png');
	browser('click', `${row} [data-product-action=edit]`);
	wait('document.querySelector("[data-image-preview]")?.naturalWidth === 32');
	browser('scrollintoview', '[data-image-preview]');
	screenshot('02-saved-image.png');
	fill('price', '1111');
	fill('specValue', 'Compact tower');
	submit();
	wait(`${rowVisible} && document.querySelector("${row}").textContent.includes("1,111")`);
	browser('reload');
	wait(`${rowVisible} && document.querySelector("${row}").textContent.includes("1,111")`);
	const updated = await readProduct();
	assert.deepEqual(updated.specifications, [['Size', 'Compact tower']]);
	assert.deepEqual(updated.match.supportedFormFactors, ['ATX', 'mATX']);
	assert.equal(updated.image, uploaded.image);
	browser('click', `${row} [data-product-action=edit]`);
	browser('upload', '[name=productImage]', imageB);
	browser('click', '[data-product-action=back]');
	wait(rowVisible);
	assert.equal((await readProduct()).image, uploaded.image, 'discarding the selected replacement keeps the image');
	browser('click', `${row} [data-product-action=edit]`);
	browser('upload', '[name=productImage]', imageB);
	submit();
	wait(rowVisible);
	const replaced = await readProduct();
	assert.notEqual(replaced.image, uploaded.image);
	assert.equal((await fetch(imageURL(uploaded))).status, 404);
	browser('reload');
	wait(rowVisible);
	browser('click', `${row} [data-product-action=edit]`);
	wait('document.querySelector("[data-image-preview]")?.naturalWidth === 32');
	browser('scrollintoview', '[data-image-preview]');
	screenshot('03-replacement-after-reload.png');
	browser('click', '[data-product-action=remove-image]');
	submit();
	wait(rowVisible);
	assert.equal((await readProduct()).image, undefined);
	assert.equal((await fetch(imageURL(replaced))).status, 404);
	console.log('Image upload passed: preview, association, discarded draft, replacement, reload, removal.');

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
	const limitedEmail = process.env.STAFF_EMAIL ?? process.env.CUSTOMER_EMAIL;
	if (limitedEmail) {
		const isStaff = Boolean(process.env.STAFF_EMAIL);
		browser('open', `${site}/login/`);
		browser('click', '#dev-sign-out');
		await signIn(limitedEmail, isStaff);
		browser('open', `${site}/staff/#products`);
		const expected = isStaff ? 'Administrator access required' : 'Staff sign-in required';
		wait(`document.querySelector("#staff-content h2")?.textContent === ${JSON.stringify(expected)}`);
		assert.equal(browser('eval', 'Boolean(document.querySelector(\'.staff-nav a[href="#products"]\')?.checkVisibility())').trim(), 'false');
		console.log('The non-administrator cannot open the Products screen, including by direct URL.');
	}
} finally {
	browser('close');
	rmSync(fixtures, { recursive: true, force: true });
}
