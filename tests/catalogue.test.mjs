import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categories, products, productSlug } from '../src/data/products.ts';
import { matchesSearch, productSearchText } from '../src/lib/catalogue.ts';

test('search matches model spelling, word order and Traditional Chinese', () => {
	assert.equal(matchesSearch('ASUS TUF GeForce RTX 4070 SUPER 顯示卡', 'super 4070'), true);
	assert.equal(matchesSearch('ASUS TUF GeForce RTX 4070 SUPER 顯示卡', 'ＲＴＸ４０７０'), true);
	assert.equal(matchesSearch('Samsung 990 PRO 2 TB', '990pro'), true);
	assert.equal(matchesSearch('Core i7-14700K', 'i7 14700k'), true);
	assert.equal(matchesSearch('顯示卡 GPU', '顯示卡'), true);
	assert.equal(matchesSearch('RTX 4060 Ti', '4070'), false);
	assert.equal(matchesSearch('RTX 4070 SUPER', '<script>'), false);
	assert.equal(matchesSearch('RTX 4070 SUPER', '   '), true);
});

test('all products have unique detail routes and known categories', () => {
	assert.equal(new Set(products.map(productSlug)).size, products.length);
	for (const product of products) {
		assert.match(productSlug(product), /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
		assert.ok(categories.some((category) => category.id === product.category));
	}
});

test('catalogue display text is English', () => {
	for (const category of categories) assert.doesNotMatch(category.name, /\p{Script=Han}/u);
	for (const product of products) {
		assert.doesNotMatch([product.name, product.spec, product.code, product.imageAlt ?? ''].join(' '), /\p{Script=Han}/u);
	}
});

test('brand metadata makes Intel and NVIDIA products discoverable', () => {
	const searchable = (product) => `${product.name} ${(product.searchBrands ?? []).join(' ')}`;
	assert.equal(products.filter((product) => matchesSearch(searchable(product), 'Intel')).length, 2);
	assert.equal(products.filter((product) => matchesSearch(searchable(product), 'NVIDIA')).length, 2);
	assert.equal(products.filter((product) => matchesSearch(searchable(product), 'AMD')).length, 4);
});

test('one absent query term excludes a product and code and category are searchable', () => {
	const product = products.find((part) => part.name === 'Core i7-14700K');
	const text = productSearchText(product);
	assert.equal(matchesSearch(text, 'Intel qzxvabsent'), false);
	assert.equal(matchesSearch(text, 'Processors'), true);
	assert.equal(matchesSearch(text, 'LGA1700'), true);
});
