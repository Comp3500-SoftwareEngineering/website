import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchesSearch, productSearchText, searchProductsModal } from '../src/lib/catalogue.ts';
import { products } from '../src/data/products.ts';

const names = (found) => found.map((product) => product.name);
const catalogue = (query) => names(products.filter((product) => matchesSearch(productSearchText(product), query)));

test('the search window finds exactly what the catalogue page finds', () => {
	for (const query of ['ryzen 7600', 'RYZEN', 'rtx-4070', 'processors', 'am5', 'zzzz', ...products.map((product) => product.name)]) {
		assert.deepEqual(names(searchProductsModal(products, query)), catalogue(query), query);
	}
	assert.ok(searchProductsModal(products, 'ryzen 7600').length > 0);
});

test('an empty query lists nothing', () => {
	assert.deepEqual(searchProductsModal(products, '   '), []);
});
