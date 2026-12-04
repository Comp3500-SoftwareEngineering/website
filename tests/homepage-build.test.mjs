import { expect, test } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

test('the storefront builds with a case category spotlight when the featured case is absent', () => {
	// Astro resolves linked dependencies using the build root's path.
	const fixtures = join(root, '.astro');
	mkdirSync(fixtures, { recursive: true });
	const fixture = mkdtempSync(join(fixtures, 'storefront-home-build-'));
	try {
		for (const path of ['src', 'public', 'astro.config.mjs', 'bun.lock', 'package.json', 'tokens.css', 'tsconfig.json', 'uno.config.ts']) {
			cpSync(join(root, path), join(fixture, path), { recursive: true });
		}
		symlinkSync(join(root, 'node_modules'), join(fixture, 'node_modules'), 'junction');
		const path = join(fixture, 'src/data/catalogue.json');
		const catalogue = JSON.parse(readFileSync(path, 'utf8'));
		catalogue.products = catalogue.products.filter((product) => product.image !== '/images/products/north.webp');
		writeFileSync(path, JSON.stringify(catalogue));

		const build = Bun.spawnSync([process.execPath, 'run', 'build'], {
			cwd: fixture,
			env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' },
			timeout: 30_000,
		});
		if (build.exitCode !== 0) throw new Error(`${build.stdout.toString()}\n${build.stderr.toString()}`);
		const home = readFileSync(join(fixture, 'dist/index.html'), 'utf8');
		expect(home).toMatch(/<a href="\/products\/\?category=cases" class="ac-spotlight">/);
		expect(home).toContain('Browse PC cases');
		expect(home).not.toContain('/products/fractal-design-north-mid-tower/');
		expect(home.match(/class="ac-product"/g)).toHaveLength(4);
	} finally {
		rmSync(fixture, { recursive: true, force: true });
	}
}, 45_000);
