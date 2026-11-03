import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const layout = readFileSync(new URL('../src/layouts/BaseLayout.astro', import.meta.url), 'utf8');
const source = layout.match(/<script is:inline id="theme-init">([\s\S]*?)<\/script>/)?.[1];
assert.ok(source, 'The theme initializer must run in the document head before first paint.');

function start({ saved = null, dark = false, blocked = false } = {}) {
	const callbacks = {};
	const attributes = {};
	const toggle = { hidden: true, setAttribute: (key, value) => { attributes[key] = value; }, addEventListener: (event, callback) => { callbacks[event] = callback; } };
	const root = { dataset: { theme: 'dark' } };
	const document = { documentElement: root, querySelector: () => toggle, addEventListener: (event, callback) => { callbacks[event] = callback; } };
	const system = { matches: dark, addEventListener: (_, callback) => { callbacks.system = callback; } };
	const storage = {
		getItem: () => { if (blocked) throw new Error('Storage blocked'); return saved; },
		setItem: (_, value) => { if (blocked) throw new Error('Storage blocked'); saved = value; },
	};
	runInNewContext(source, { document, window: { matchMedia: () => system, localStorage: storage } });
	callbacks.DOMContentLoaded();
	return { root, toggle, attributes, callbacks, saved: () => saved };
}

test('theme follows system preferences until a visitor chooses a mode', () => {
	const app = start();
	assert.equal(app.root.dataset.theme, 'light');
	assert.equal(app.toggle.hidden, false);
	app.callbacks.system({ matches: true });
	assert.equal(app.root.dataset.theme, 'dark');
	app.callbacks.click();
	assert.equal(app.root.dataset.theme, 'light');
	assert.equal(app.saved(), 'light');
	assert.equal(app.attributes['aria-pressed'], 'false');
	app.callbacks.system({ matches: true });
	assert.equal(app.root.dataset.theme, 'light');
});

test('saved themes survive reloads and invalid values are ignored', () => {
	assert.equal(start({ saved: 'dark' }).root.dataset.theme, 'dark');
	assert.equal(start({ saved: 'light', dark: true }).root.dataset.theme, 'light');
	assert.equal(start({ saved: 'invalid', dark: true }).root.dataset.theme, 'dark');
});

test('theme switching still works when browser storage is blocked', () => {
	const app = start({ blocked: true });
	app.callbacks.click();
	assert.equal(app.root.dataset.theme, 'dark');
	assert.equal(app.attributes['aria-pressed'], 'true');
});
