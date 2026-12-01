// Run with bun tests/lookup.bench.mjs. Timing is diagnostic, never a flaky CI assertion.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { products, productSlug } from '../src/data/products.ts';
import { findPart, slotParts } from '../src/lib/custom-build.ts';
import { filterParts } from '../src/lib/part-filter.ts';

const lookups = products.map((product) => [product.category, productSlug(product)]);
const samples = [];
let hits = 0;
for (let run = 0; run < 6; run++) {
	const start = performance.now();
	for (let repeat = 0; repeat < 10000; repeat++) for (const [slot, slug] of lookups) hits += Boolean(findPart(slot, slug));
	if (run) samples.push(performance.now() - start);
}
assert.equal(hits, 6 * 10000 * lookups.length);
samples.sort((a, b) => a - b);
console.log(JSON.stringify({ operation: 'lookup', lookups: 10000 * lookups.length, medianMs: samples[2], samplesMs: samples }));

const parts = slotParts('processors');
for (const query of ['', 'intel']) {
	const samples = [];
	let count = 0;
	for (let run = 0; run < 6; run++) {
		const start = performance.now();
		for (let repeat = 0; repeat < 50000; repeat++) count += filterParts(parts, { query, chips: [], mode: 'all', sort: 'default' }).length;
		if (run) samples.push(performance.now() - start);
	}
	assert.equal(count, 6 * 50000 * (query ? 2 : 4));
	samples.sort((a, b) => a - b);
	console.log(JSON.stringify({ operation: 'filter', query, calls: 50000, medianMs: samples[2], samplesMs: samples }));
}
