import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { storefrontHome } from '../src/lib/storefront-home.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const shapes = (svg) => [...svg.matchAll(/<path fill="(#[0-9A-Fa-f]{6})"[^>]*? d="([^"]+)"/g)].map(([, fill, d]) => `${fill} ${d}`);

test('the header and the footer carry the 4RC brand, not the old name', () => {
	const header = read('src/components/SiteHeader.astro');
	expect(header).toContain('src="/images/4rc-logo.svg"');
	expect(header).toContain('aria-label="4RC home"');
	for (const file of [header, read('src/components/SiteFooter.astro')]) expect(file).not.toMatch(/COMP(<span[^>]*>\/<\/span>|\/)3500/);
});

test('the tab icon is the 4RC mark on a square canvas', () => {
	const logo = shapes(read('public/images/4rc-logo.svg'));
	const favicon = read('public/favicon.svg');
	expect(logo.length).toBeGreaterThan(0);
	expect(shapes(favicon)).toEqual(logo);
	const [, , width, height] = favicon.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
	expect(width).toBe(height);
});

test('storefront home links use the A+C root route', () => {
	expect(storefrontHome).toBe('/');
	const logo = read('src/pages/index.astro').match(/<a\b[^>]*\bclass="ac-brand"[^>]*>/)?.[0];
	expect(logo).toContain('href={storefrontHome}');
	expect(logo).toContain('aria-label="4RC home"');
	expect(read('src/components/SiteHeader.astro').match(/<a\b[^>]*\baria-label="4RC home"[^>]*>/)?.[0]).toContain('href={storefrontHome}');
	expect(read('src/components/SiteHeader.astro')).toMatch(/<a href=\{storefrontHome\}[^>]*>Home<\/a>/);
	expect(read('src/components/SiteFooter.astro')).toContain("[storefrontHome, 'Home']");
	for (const page of ['products/index', 'staff/index']) {
		expect(read(`src/pages/${page}.astro`)).toContain('<a href={storefrontHome}>Home</a>');
	}
});

test('the old prototype route redirects instead of rendering a second homepage', () => {
	expect(existsSync(new URL('../src/pages/ac-prototype.astro', import.meta.url))).toBe(false);
	expect(read('astro.config.mjs')).toContain("'/ac-prototype': '/'");
	const redirects = read('public/_redirects').split(/\r?\n/);
	for (const route of ['/ac-prototype', '/ac-prototype/']) {
		expect(redirects.filter((rule) => rule.split(/\s+/)[0] === route)).toEqual([`${route} / 308`]);
	}
});

test('the staff page does not repeat the logo the header already shows', () => {
	expect(read('src/pages/staff/index.astro')).not.toContain('4rc-logo.svg');
});

test('the Chakra Petch font is credited on the licences page and ships with its licence', () => {
	expect(read('src/pages/licenses.astro')).toContain('Chakra Petch');
	const licence = read('src/assets/ac/OFL.txt').replaceAll('\r\n', '\n').trim();
	const notices = read('public/third-party-notices.txt').replaceAll('\r\n', '\n');
	expect(notices).toContain('Chakra Petch\n------------\n' + licence);
});
