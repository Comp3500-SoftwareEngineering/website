import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the 404 page is served for unknown addresses, is not indexed and uses the site home link and button', () => {
	expect(read('wrangler.jsonc')).toContain('"not_found_handling": "404-page"');
	const page = read('src/pages/404.astro');
	expect(page).toMatch(/<BaseLayout [^>]*\bnoindex\b/);
	expect(page).toContain('<a href={storefrontHome} class="btn btn-primary btn-action');
	expect(page).not.toContain('<style');
});
