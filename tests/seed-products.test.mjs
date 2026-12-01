import assert from 'node:assert/strict';
import { test } from 'node:test';
import { products } from '../src/data/products.ts';
import { seedDocuments, seedScript } from '../scripts/seed-products.ts';

test('the seed holds every product once, keyed by its slug', () => {
	const { products: docs, categories } = seedDocuments();
	assert.equal(docs.length, products.length);
	assert.equal(new Set(docs.map((doc) => doc._id)).size, docs.length);
	assert.equal(categories.length, 8);
	assert.ok(docs.every((doc) => doc.specifications.length > 0 && doc.price.startsWith('HK$')));
	assert.ok(seedScript().includes('"_id":"ryzen-5-7600"'));
});
