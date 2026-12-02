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

test('the seed script is plain ASCII and still carries every character of the catalogue', () => {
	const script = seedScript();
	assert.match(script, /^[\x00-\x7f]*$/, 'a non-ASCII byte would be garbled by a shell with another code page');
	const { products: docs } = seedDocuments();
	assert.ok(docs.some((doc) => /[^\x00-\x7f]/.test(JSON.stringify(doc))), 'the catalogue has non-ASCII text, so this check is meaningful');
	const literals = [...script.matchAll(/const docs = (.*);\n/g)].map((match) => JSON.parse(match[1]));
	assert.deepEqual(literals[1], JSON.parse(JSON.stringify(docs)));
});
