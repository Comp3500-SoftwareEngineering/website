import assert from 'node:assert/strict';
import { test } from 'node:test';
import { products, productSlug } from '../src/data/products.ts';
import * as build from '../src/lib/custom-build.ts';
import { filterParts } from '../src/lib/part-filter.ts';
import { evaluateFacts } from '../src/lib/build-match.ts';
import { matchesSearch, productSearchText } from '../src/lib/catalogue.ts';

test('quantity clamping is bounded and idempotent across numeric boundaries', () => {
	for (const value of [NaN, Infinity, -Infinity, Number.MAX_VALUE, -Number.MAX_VALUE, ...Array.from({ length: 10001 }, (_, i) => (i - 5000) / 17)]) {
		const quantity = build.clampQuantity(value);
		assert.ok(Number.isInteger(quantity) && quantity >= 1 && quantity <= build.MAX_QUANTITY);
		assert.equal(build.clampQuantity(quantity), quantity);
	}
});

test('catalogue search ignores case, term order and fullwidth ASCII', () => {
	for (const product of products) {
		const text = productSearchText(product);
		const terms = product.name.split(/\s+/);
		assert.ok(matchesSearch(text, terms.reverse().join(' ')));
		assert.ok(matchesSearch(text, product.name.toUpperCase()));
		assert.ok(matchesSearch(text, product.name.replace(/[!-~]/g, (char) => String.fromCharCode(char.charCodeAt(0) + 0xfee0))));
	}
});

test('power and M.2 warnings agree with capacity inequalities for every catalogue combination and quantity', () => {
	for (const cpu of build.slotParts('processors')) for (const gpu of build.slotParts('graphics')) for (const psu of build.slotParts('power')) {
		for (let quantity = 1; quantity <= build.MAX_QUANTITY; quantity++) {
			const result = evaluateFacts({ processors: { ...cpu.match, name: cpu.name }, graphics: { ...gpu.match, name: gpu.name, quantity }, power: { ...psu.match, name: psu.name } });
			assert.equal(result.warnings.some((item) => item.ruleId === 'R2'), psu.match.wattage < cpu.match.wattage + gpu.match.wattage * quantity + 400);
		}
	}
	for (const board of build.slotParts('motherboards')) for (const drive of build.slotParts('storage')) {
		for (let quantity = 1; quantity <= build.MAX_QUANTITY; quantity++) {
			const result = evaluateFacts({ motherboards: { ...board.match, name: board.name }, storage: { ...drive.match, name: drive.name, quantity } });
			assert.equal(result.warnings.some((item) => item.ruleId === 'R4'), drive.match.storageInterface === 'M.2' && quantity > board.match.m2Slots);
		}
	}
});

test('lookup agrees with the catalogue for every slot and slug', () => {
	for (const slot of build.slots) {
		for (const product of products) {
			assert.equal(build.findPart(slot.id, productSlug(product)), product.category === slot.id ? product : undefined);
		}
		for (const slug of ['', '__proto__', 'constructor', 'missing']) assert.equal(build.findPart(slot.id, slug), undefined);
	}
});

test('cleared filters return every part for every mode and sort (f758d33)', () => {
	for (const slot of build.slots) for (const mode of ['all', 'any']) for (const sort of ['default', 'price-asc', 'price-desc']) for (const query of ['', '   ', '\t\n']) {
		const parts = build.slotParts(slot.id);
		assert.deepEqual(new Set(filterParts(parts, { query, chips: [], mode, sort })), new Set(parts));
	}
});

test('deserialization is total and canonical for hostile JSON quantities', () => {
	const values = [null, false, [], {}, { toString: null }, { valueOf: null, toString: 1 }, '', 'NaN', 'Infinity', -1, 0, 1.5, 1e300];
	for (const quantity of values) {
		const state = build.deserialize(JSON.stringify({ builds: [{ id: '1', name: 'Rig', parts: { memory: { slug: 'flare-x5-32-gb', quantity } } }] }));
		assert.deepEqual(build.deserialize(build.serialize(state)), state);
	}
});

test('new build ids stay unique after restoring extreme numeric ids', () => {
	for (const id of ['1', 'Infinity', '1e309', String(Number.MAX_SAFE_INTEGER), '9007199254740992']) {
		const restored = build.deserialize(JSON.stringify({ builds: [{ id, name: 'Rig', parts: {} }] }));
		const state = build.addBuild(build.addBuild(restored));
		assert.equal(new Set(state.builds.map((item) => item.id)).size, state.builds.length, `duplicate id after restoring ${id}`);
	}
});

test('generated operation sequences preserve state, totals, round trips and input immutability', () => {
	let seed = 3500;
	const random = (max) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 2 ** 32 * max); };
	let state = build.initialState();
	for (let step = 0; step < 5000; step++) {
		const before = build.serialize(state);
		const product = products[random(products.length)];
		const slot = product.category;
		const operations = [
			() => build.choosePart(state, slot, productSlug(product)),
			() => build.setQuantity(state, slot, random(30) - 10.5),
			() => build.removePart(state, slot),
			() => state.builds.length < 8 ? build.addBuild(state) : build.deleteBuild(state),
			() => build.renameBuild(state, ' 🎮'.repeat(random(30))),
			() => build.switchBuild(state, state.builds[random(state.builds.length)].id),
			() => build.deleteBuild(state),
			() => build.restoreShared(state, { [slot]: { slug: productSlug(product), quantity: 1 } }),
		];
		const next = operations[random(operations.length)]();
		assert.equal(build.serialize(state), before, `mutated input at step ${step}`);
		for (const item of state.builds.filter((item) => item.id !== state.activeId)) {
			assert.deepEqual(next.builds.find((kept) => kept.id === item.id), item, `changed inactive build at step ${step}`);
		}
		state = next;
		assert.ok(state.builds.length > 0);
		assert.ok(state.builds.some((item) => item.id === state.activeId));
		assert.equal(new Set(state.builds.map((item) => item.id)).size, state.builds.length);
		assert.deepEqual(build.deserialize(build.serialize(state)), state);
		for (const item of state.builds) {
			assert.ok([...item.name].length > 0 && [...item.name].length <= build.MAX_NAME_LENGTH);
			let total = 0;
			for (const [slot, part] of Object.entries(item.parts)) {
				const product = build.findPart(slot, part.slug);
				assert.ok(product);
				assert.ok(Number.isInteger(part.quantity) && part.quantity >= 1 && part.quantity <= build.MAX_QUANTITY);
				total += build.parsePrice(product.price) * part.quantity;
			}
			assert.equal(build.buildTotal(item), total);
			assert.deepEqual(build.decodeShare(build.encodeShare(item)) ?? {}, item.parts);
			const restored = build.restoreShared(state, item.parts);
			assert.equal(restored.builds.length, state.builds.length);
			assert.deepEqual(build.activeBuild(restored).parts, item.parts);
		}
	}
});
