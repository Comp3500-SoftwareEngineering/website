import { expect, test } from 'bun:test';
import { matchesSearch, productSearchText } from '../src/lib/catalogue.ts';
import { createStaffDemo, filterInventory } from '../src/lib/staff-demo.ts';
import { photo } from '../src/lib/staff-portal.ts';
import { products } from '../src/data/products.ts';
import fixture from './fixtures/staff-data.json';

const fresh = () => createStaffDemo(structuredClone(fixture));

const found = (query) => filterInventory(fresh(), new URLSearchParams(query)).map(({ product }) => product.slug);

test('inventory search finds parts the way the catalogue does', () => {
	for (const q of ['rtx4070', 'RTX-4070', '990 pro 2tb', 'ryzen 7800x3d', 'am5', 'processors', 'zzzz']) {
		const expected = products.filter((product) => matchesSearch(productSearchText(product), q)).length;
		expect(found({ q }).length, q).toBe(expected);
	}
	expect(found({ q: 'rtx4070' }).length).toBeGreaterThan(0);
});

test('category and text narrow together, and no filter lists every part', () => {
	expect(found({}).length).toBe(products.length);
	expect(found({ category: 'memory' }).length).toBe(products.filter((product) => product.category === 'memory').length);
	expect(found({ q: 'ryzen', category: 'memory' })).toEqual([]);
});

test('a part without a photo renders without an image instead of failing', () => {
	expect(photo({ name: 'No photo part' })).toBe('<span class="staff-photo" aria-hidden="true"></span>');
	expect(photo({ image: '/images/products/a.webp' })).toContain('src="/images/products/a.webp"');
});
