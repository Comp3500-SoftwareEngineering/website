import assert from 'node:assert/strict';
import { test } from 'node:test';
import snapshot from '../src/data/catalogue.json' with { type: 'json' };
import { categories, products, productSlug } from '../src/data/products.ts';

test('the MongoDB snapshot is well formed and agrees with the typed catalogue', () => {
	assert.deepEqual(snapshot.categories, categories.map(({ id, name }) => ({ id, name })));
	assert.equal(snapshot.products.length, products.length);
	const slugs = snapshot.products.map((product) => product.slug);
	assert.equal(new Set(slugs).size, slugs.length, 'slugs must be unique');
	snapshot.products.forEach((product, index) => {
		assert.equal(product.slug, productSlug(products[index]), `${product.name}: slug must match its name`);
		assert.ok(categories.some((category) => category.id === product.category), `${product.name}: unknown category`);
		assert.match(product.price, /^HK\$ [\d,]+$/);
		assert.ok(product.specifications.length > 0 && product.specifications.every((row) => row.length === 2));
	});
});
