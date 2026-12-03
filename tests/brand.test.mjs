import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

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

test('the prototype logo links to the storefront homepage', () => {
	const logo = read('src/pages/ac-prototype.astro').match(/<a\b[^>]*\bclass="ac-brand"[^>]*>/)?.[0];
	expect(logo).toContain('href="/"');
	expect(logo).toContain('aria-label="4RC home"');
});

test('the staff page does not repeat the logo the header already shows', () => {
	expect(read('src/pages/staff/index.astro')).not.toContain('4rc-logo.svg');
});
