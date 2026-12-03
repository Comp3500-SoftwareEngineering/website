import { afterEach, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import router, { previewHost } from '../preview-router/index.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function upstream(response = () => new Response('page', { headers: { 'Content-Type': 'text/html' } })) {
	const seen = [];
	globalThis.fetch = async (request, init) => {
		seen.push({ url: request.url, method: request.method, redirect: init?.redirect ?? request.redirect });
		return response(request);
	};
	return seen;
}

test('a branch or deployment name maps to the same preview on workers.dev', () => {
	for (const name of ['feat-website-compliance', 'ui-uximprovement', 'aed01588']) {
		expect(previewHost(`${name}-dev-store.4realcomputer.com`)).toBe(`${name}-website.ummit.workers.dev`);
	}
});

test('nothing else is forwarded anywhere', () => {
	for (const host of [
		'store.4realcomputer.com', 'dev-store.4realcomputer.com', '-dev-store.4realcomputer.com', 'x-dev-store.4realcomputer.com.evil.test',
		'a.b-dev-store.4realcomputer.com', 'x-dev-store.4realcomputerXcom', 'evil.test', 'x_y-dev-store.4realcomputer.com',
	]) expect(previewHost(host), host).toBeNull();
});

test('path, query and method are kept, and previews are hidden from search engines', async () => {
	const seen = upstream();
	const response = await router.fetch(new Request('https://abc-dev-store.4realcomputer.com/products/?q=ryzen', { method: 'HEAD' }));
	expect(seen).toEqual([{ url: 'https://abc-website.ummit.workers.dev/products/?q=ryzen', method: 'HEAD', redirect: 'manual' }]);
	expect(response.status).toBe(200);
	expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
	expect(response.headers.get('Content-Type')).toBe('text/html');
});

test('a redirect stays on the dev-store address', async () => {
	upstream(() => new Response(null, { status: 307, headers: { Location: 'https://abc-website.ummit.workers.dev/build/' } }));
	const response = await router.fetch(new Request('https://abc-dev-store.4realcomputer.com/build'));
	expect(response.headers.get('Location')).toBe('https://abc-dev-store.4realcomputer.com/build/');
});

test('an unknown host is a 404 without any request upstream', async () => {
	const seen = upstream();
	const response = await router.fetch(new Request('https://zzz.4realcomputer.com/'));
	expect(response.status).toBe(404);
	expect(seen).toEqual([]);
});

test('the Worker only claims the dev-store addresses and may reach its own account', () => {
	const config = JSON.parse(readFileSync(new URL('../preview-router/wrangler.jsonc', import.meta.url), 'utf8'));
	expect(config.routes).toEqual([{ pattern: '*-dev-store.4realcomputer.com/*', zone_name: '4realcomputer.com' }]);
	expect(config.workers_dev).toBe(false);
	expect(config.preview_urls).toBe(false);
	expect(config.compatibility_flags).toContain('global_fetch_strictly_public');
	expect(config.name).not.toBe('website');
});
