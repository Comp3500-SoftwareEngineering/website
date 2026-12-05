import assert from 'node:assert/strict';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { slots, slotParts } from '../src/lib/custom-build.ts';
import { browserSession } from './helpers/browser.mjs';

const browser = browserSession(process.env.BROWSER_SESSION ?? `storefront-builder-${process.pid}`);
const baseUrl = process.env.TEST_URL ?? 'http://localhost:4399';
const evidence = mkdtempSync(join(tmpdir(), 'storefront-builder-evidence-'));
const wait = (condition) => browser('wait', '--fn', condition);
const capture = (name) => {
	const path = join(evidence, `${name}.png`);
	browser('screenshot', path);
	assert.ok(existsSync(path));
};

browser('open', `${baseUrl}/build/`);
wait('document.querySelector("#custom-build:not([inert])")');
assert.match(browser('get', 'title'), /Custom build/);

browser('set', 'viewport', '1280', '900');
const memoryCard = '.build-slot[data-slot=memory]';
const memoryButton = `${memoryCard} [data-select-slot]`;
browser('snapshot', '-i');
browser('hover', memoryButton);
wait(`document.querySelector('${memoryButton}:hover') && !document.querySelector('${memoryCard}').getAnimations({ subtree: true }).length`);
const background = (selector) => JSON.parse(browser('eval', `getComputedStyle(document.querySelector('${selector}')).backgroundColor`));
assert.notEqual(background(memoryCard), 'rgba(0, 0, 0, 0)', 'Hover highlights the whole category card');
assert.equal(background(memoryButton), 'rgba(0, 0, 0, 0)', 'The category button stays transparent on hover');

const viewports = [[320, 568], [390, 844], [768, 600], [1024, 600], [1024, 768], [1280, 720], [1440, 900]];
for (const [index, [width, height]] of viewports.entries()) {
	console.log(`Checking picker at ${width}x${height}`);
	browser('set', 'viewport', String(width), String(height));
	browser('select', '#picker-slot', 'processors');
	browser('scroll', 'up', '10000');
	const slug = index % 2 ? 'amd-ryzen-7-7800x3d' : 'ryzen-5-7600';
	browser('click', `[data-results="processors"] [data-part="${slug}"]`);
	wait(`document.querySelector('[data-slot="processors"] [data-slot-part]').textContent === '${index % 2 ? 'AMD Ryzen 7 7800X3D' : 'Ryzen 5 7600'}' && !document.querySelector('#build-save-status').textContent`);
	capture(`picker-${width}-${height}`);
}

for (const [index, slot] of slots.entries()) {
	browser('select', '#picker-slot', slot.id);
	browser('click', `[data-match="${index % 2 ? 'any' : 'all'}"]`);
	browser('select', '#picker-sort', index % 2 ? 'price-desc' : 'price-asc');
	browser('click', '[data-compat="on"]');
	browser('fill', '#picker-search', 'no-match-3500');
	wait('!document.querySelector("#picker-empty").hidden');
	if (!index) capture('empty-before-recovery');
	browser('click', '#picker-clear');
	wait(`document.querySelector('#picker-count').textContent === 'Parts: ${slotParts(slot.id).length}' && document.querySelector('[data-compat="off"]').getAttribute('aria-pressed') === 'true' && document.querySelector('#picker-search').value === ''`);
	if (!index) capture('all-after-recovery');
}

const total = browser('get', 'text', '#build-total').trim();
browser('reload');
wait('document.querySelector("#custom-build:not([inert])")');
assert.equal(browser('get', 'text', '#build-total').trim(), total);
browser('click', '#build-next');
wait('!document.querySelector("#build-summary").hidden');
capture('summary');
browser('click', '#build-share');
wait('document.querySelector("#build-share-dialog")?.matches(":modal")');
assert.match(JSON.parse(browser('eval', 'document.querySelector("#build-share-link").value')), /\/build\/\?processors=/, 'the dialog shows the share link');
capture('share-dialog');
browser('click', '#build-share-copy');
wait('/Link copied|Copy the selected link/.test(document.querySelector("#build-share-result").textContent)');
browser('press', 'Escape');
wait('!document.querySelector("#build-share-dialog").open && document.activeElement.id === "build-share"');

const writer = `writer-${process.pid}`;
const viewer = `viewer-${process.pid}`;
browser('tab', 'new', '--label', writer, `${baseUrl}/build/`);
browser('tab', writer);
wait('document.querySelector("#custom-build:not([inert])")');
assert.match(browser('get', 'text', '#build-total'), /HK\$ 1,399/);
browser('tab', 'new', '--label', viewer, `${baseUrl}/build/`);
browser('tab', viewer);
wait('document.querySelector("#custom-build:not([inert])")');
assert.match(browser('get', 'text', '#build-total'), /HK\$ 1,399/);
browser('tab', writer);
assert.match(browser('get', 'text', '#build-total'), /HK\$ 1,399/);
browser('select', '#picker-slot', 'processors');
browser('click', '[data-results="processors"] [data-part="amd-ryzen-7-7800x3d"]');
wait('document.querySelector("#build-total").textContent === "HK$ 2,799" && !document.querySelector("#build-save-status").textContent');
browser('tab', viewer);
wait('document.querySelector("#build-total").textContent === "HK$ 2,799" && !document.querySelector("#build-save-status").textContent');
capture('other-tab-refreshed');
browser('tab', writer);
browser('reload');
wait('document.querySelector("#custom-build:not([inert])")');
assert.match(browser('get', 'text', '#build-total'), /HK\$ 2,799/);
capture('writer-after-reload');
console.log(`Builder passed ${viewports.length} viewports, ${slots.length} empty-picker recoveries, reload, summary and two-tab refresh. Evidence: ${evidence}`);
