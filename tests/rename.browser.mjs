import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browserSession } from './helpers/browser.mjs';

const browser = browserSession(process.env.BROWSER_SESSION ?? `storefront-rename-${process.pid}`, true);
const baseUrl = process.env.TEST_URL ?? 'http://localhost:4399';
const bundle = await Bun.build({ entrypoints: ['tests/fixtures/rename-browser.mjs'], target: 'browser', minify: true });
if (!bundle.success) throw new AggregateError(bundle.logs, 'Rename fixture bundle failed');
const source = await bundle.outputs[0].text();
const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response(source, {
	headers: { 'Content-Type': 'text/javascript', 'Access-Control-Allow-Origin': new URL(baseUrl).origin },
}) });
const fixture = `http://127.0.0.1:${server.port}/rename.js`;
const publish = (name) => browser('eval', `import(${JSON.stringify(fixture)}).then(module => module.publish(${JSON.stringify(name)}))`);
const wait = async (condition) => {
	try {
		await browser('wait', '--fn', condition);
	} catch (error) {
		throw new Error(`Builder condition failed: ${condition}`, { cause: error });
	}
};
const evidence = mkdtempSync(join(tmpdir(), 'storefront-rename-evidence-'));
const capture = async (name) => {
	const path = join(evidence, `${name}.png`);
	await browser('screenshot', path);
	assert.ok(existsSync(path));
};

try {
	await browser('open', `${baseUrl}/build/`);
	await wait('document.querySelector("#custom-build:not([inert])")');
	assert.match(await browser('get', 'title'), /Custom build/);
	await browser('click', '[data-results="processors"] [data-part="ryzen-5-7600"]');
	await wait('!document.querySelector("#build-save-status").textContent');
	await browser('click', '#build-delete');
	await publish('Remote deletion prompt');
	await wait('!document.querySelector("#build-confirm").hidden && document.querySelector("#build-confirm-text").textContent.includes("Build 1")');
	await browser('click', '#build-confirm-cancel');
	await wait('document.querySelector("#build-tabs [aria-pressed=true]").textContent === "Remote deletion prompt"');

	await browser('click', '#build-delete');
	await publish('Remote after Escape');
	await wait('!document.querySelector("#build-confirm").hidden && document.querySelector("#build-confirm-text").textContent.includes("Remote deletion prompt")');
	await browser('press', 'Escape');
	await wait('document.querySelector("#build-confirm").hidden && document.querySelector("#build-tabs [aria-pressed=true]").textContent === "Remote after Escape"');
	await capture('escape-applies-deferred-delete-refresh');

	await browser('eval', `import(${JSON.stringify(fixture)}).then(module => module.publishOnStorageClear('Remote after clear'))`);
	await wait('document.querySelector("#build-tabs [aria-pressed=true]").textContent === "Remote after clear"');
	await capture('storage-clear-refreshes-clean-tab');

	await browser('click', '#build-rename');
	await browser('fill', '#build-tabs input', 'Unfinished rename');
	await publish('Remote after cancel');
	await wait('document.querySelector("#build-tabs input").value === "Unfinished rename" && document.activeElement === document.querySelector("#build-tabs input")');
	await capture('rename-keeps-input-and-focus');
	await browser('press', 'Escape');
	await wait('document.querySelector("#build-tabs [aria-pressed=true]").textContent === "Remote after cancel" && document.activeElement.id === "build-rename"');
	await capture('cancel-applies-deferred-refresh');

	await browser('click', '#build-rename');
	await browser('fill', '#build-tabs input', 'My unsaved draft');
	await publish('Remote after commit');
	await browser('press', 'Enter');
	await wait('document.querySelector("#build-save-status").textContent.includes("another tab") && document.querySelector("#build-tabs [aria-pressed=true]").textContent === "My unsaved draft"');
	assert.match(await browser('eval', `import(${JSON.stringify(fixture)}).then(module => module.savedName())`), /Remote after commit/);
	await capture('stale-rename-retains-draft');
	console.log(`Rename, focus, cancellation, storage clear and stale draft checks passed. Evidence: ${evidence}`);
} finally {
	server.stop();
}
