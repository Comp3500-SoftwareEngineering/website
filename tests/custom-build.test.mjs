import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categories, products, productSlug } from '../src/data/products.ts';
import { productSearchText } from '../src/lib/catalogue.ts';
import {
	activeBuild,
	addBuild,
	buildTotal,
	choosePart,
	clampQuantity,
	decodeShare,
	deleteBuild,
	deserialize,
	encodeShare,
	findPart,
	formatHkd,
	initialState,
	parsePrice,
	removePart,
	renameBuild,
	restoreShared,
	selectedCount,
	serialize,
	setQuantity,
	slots,
	switchBuild,
} from '../src/lib/custom-build.ts';
import { filterParts, partChips, slotChips } from '../src/lib/part-filter.ts';

const snapshot = (value) => JSON.parse(JSON.stringify(value));
const slug = (name) => productSlug(products.find((product) => product.name === name));
const pick = (state, category, name) => choosePart(state, category, slug(name));
const full = (state) => [
	['processors', 'AMD Ryzen 7 7800X3D'],
	['graphics', 'ASUS TUF Gaming GeForce RTX 4070 SUPER'],
	['motherboards', 'B650 Steel WiFi'],
	['memory', 'Flare X5 32 GB'],
	['storage', 'Samsung 990 PRO 2 TB'],
	['power', 'RM850e'],
	['cases', 'Fractal Design North Mid-Tower'],
	['cooling', 'Liquid Freezer III 240'],
].reduce((next, [category, name]) => pick(next, category, name), state);
const names = (list) => list.map((product) => product.name);

test('every catalogue price reads and formats back to the same text', () => {
	for (const product of products) assert.equal(formatHkd(parsePrice(product.price)), product.price);
	assert.equal(formatHkd(0), 'HK$ 0');
});

test('slots follow the catalogue categories and each one has parts', () => {
	assert.deepEqual(slots.map((slot) => slot.id), categories.map((category) => category.id));
	assert.deepEqual(slots.map((slot) => slot.name), categories.map((category) => category.name));
	for (const slot of slots) {
		const categoryParts = products.filter((product) => product.category === slot.id);
		assert.ok(slot.kind);
		assert.ok(categoryParts.length > 0);
		assert.equal(findPart(slot.id, productSlug(categoryParts[0]))?.name, categoryParts[0].name);
	}
});

test('the validation examples produce the specified totals and links', () => {
	const filled = full(initialState());
	assert.equal(selectedCount(activeBuild(filled)), 8);
	assert.equal(formatHkd(buildTotal(activeBuild(filled))), 'HK$ 14,592');

	const doubled = setQuantity(filled, 'memory', 2);
	assert.equal(formatHkd(buildTotal(activeBuild(doubled))), 'HK$ 15,491');
	assert.equal(encodeShare(activeBuild(doubled)), 'processors=amd-ryzen-7-7800x3d&graphics=asus-tuf-gaming-geforce-rtx-4070-super&motherboards=b650-steel-wifi&memory=flare-x5-32-gb*2&storage=samsung-990-pro-2-tb&power=rm850e&cases=fractal-design-north-mid-tower&cooling=liquid-freezer-iii-240');

	const replaced = pick(doubled, 'memory', 'Fury Beast 64 GB');
	assert.deepEqual(activeBuild(replaced).parts.memory, { slug: 'fury-beast-64-gb', quantity: 1 });
	assert.equal(formatHkd(buildTotal(activeBuild(replaced))), 'HK$ 15,292');

	const removed = removePart(filled, 'cooling');
	assert.equal(selectedCount(activeBuild(removed)), 7);
	assert.equal(formatHkd(buildTotal(activeBuild(removed))), 'HK$ 13,693');

	let partial = pick(initialState(), 'processors', 'Ryzen 5 7600');
	partial = pick(partial, 'graphics', 'Radeon RX 7600 XT');
	assert.equal(selectedCount(activeBuild(partial)), 2);
	assert.equal(formatHkd(buildTotal(activeBuild(partial))), 'HK$ 4,098');

	let mismatch = pick(initialState(), 'processors', 'Core i7-14700K');
	mismatch = pick(mismatch, 'motherboards', 'B650 Steel WiFi');
	assert.equal(formatHkd(buildTotal(activeBuild(mismatch))), 'HK$ 4,798');
});

test('quantity is a whole number from 1 to 9', () => {
	const state = pick(initialState(), 'memory', 'Flare X5 32 GB');
	for (const [value, expected] of [[0, 1], [-3, 1], [10, 9], [99, 9], [2.9, 2], [Number.NaN, 1]]) {
		assert.equal(clampQuantity(value), expected);
		assert.equal(activeBuild(setQuantity(state, 'memory', value)).parts.memory.quantity, expected);
	}
	const empty = initialState();
	assert.equal(setQuantity(empty, 'memory', 2), empty);
});

test('choosing the current part keeps its quantity and a foreign slug is ignored', () => {
	const doubled = setQuantity(pick(initialState(), 'memory', 'Flare X5 32 GB'), 'memory', 2);
	assert.equal(pick(doubled, 'memory', 'Flare X5 32 GB'), doubled);
	const empty = initialState();
	assert.equal(choosePart(empty, 'memory', slug('Ryzen 5 7600')), empty);
});

test('build names, rename and delete follow the rules', () => {
	let state = addBuild(addBuild(initialState()));
	assert.deepEqual(state.builds.map((build) => build.name), ['Build 1', 'Build 2', 'Build 3']);
	state = switchBuild(state, '1');
	state = deleteBuild(state);
	assert.equal(state.activeId, '2');
	state = addBuild(state);
	assert.deepEqual(state.builds.map((build) => `${build.id}:${build.name}`), ['2:Build 2', '3:Build 3', '4:Build 1']);
	assert.equal(state.activeId, '4');

	const renamed = renameBuild(state, '   Gaming rig for my brother, 2026 edition   ');
	assert.equal(activeBuild(renamed).name, 'Gaming rig for my brothe');
	assert.equal(activeBuild(renamed).name.length, 24);
	assert.equal(renameBuild(renamed, '   '), renamed);

	const only = deleteBuild(pick(initialState(), 'cases', 'H6 Flow'));
	assert.deepEqual(only, initialState());
	assert.equal(switchBuild(state, 'missing'), state);
});

test('rename counts characters, not UTF-16 units', () => {
	const state = renameBuild(initialState(), '🎮'.repeat(30));
	assert.equal([...activeBuild(state).name].length, 24);
});

test('a share link keeps valid parts and drops the rest', () => {
	const doubled = setQuantity(full(initialState()), 'memory', 2);
	const restored = decodeShare(`?${encodeShare(activeBuild(doubled))}`);
	assert.equal(restored.memory.quantity, 2);
	assert.equal(decodeShare('?processors=old-part&memory=ryzen-5-7600&foo=bar'), undefined);
	assert.equal(decodeShare('?view=summary'), undefined);
	const mixed = decodeShare('?processors=ryzen-5-7600*0&memory=flare-x5-32-gb*12&storage=nope&cases=h6-flow*x');
	assert.deepEqual(mixed, {
		processors: { slug: 'ryzen-5-7600', quantity: 1 },
		memory: { slug: 'flare-x5-32-gb', quantity: 9 },
		cases: { slug: 'h6-flow', quantity: 1 },
	});
	assert.equal(encodeShare(activeBuild(initialState())), '');
});

test('restoring a link fills, reuses, or adds a build', () => {
	const parts = decodeShare(`?${encodeShare(activeBuild(setQuantity(full(initialState()), 'memory', 2)))}`);
	const filled = restoreShared(initialState(), parts);
	assert.equal(filled.builds.length, 1);
	assert.equal(formatHkd(buildTotal(activeBuild(filled))), 'HK$ 15,491');

	const again = restoreShared(filled, parts);
	assert.equal(again.builds.length, 1);
	assert.equal(again.activeId, filled.activeId);

	let partial = pick(initialState(), 'processors', 'Ryzen 5 7600');
	partial = pick(partial, 'graphics', 'Radeon RX 7600 XT');
	const added = restoreShared(partial, parts);
	assert.deepEqual(added.builds.map((build) => build.name), ['Build 1', 'Build 2']);
	assert.equal(added.activeId, '2');
	assert.equal(formatHkd(buildTotal(activeBuild(added))), 'HK$ 15,491');
});

test('saved data falls back when it is unreadable or stale', () => {
	assert.deepEqual(deserialize(null), initialState());
	assert.deepEqual(deserialize('not json'), initialState());
	assert.deepEqual(deserialize('[]'), initialState());
	assert.deepEqual(deserialize('{"builds":[]}'), initialState());

	const stale = deserialize(JSON.stringify({
		activeId: '9',
		builds: [{ id: '2', name: '   ', parts: { memory: { slug: 'old-part', quantity: 2 }, cases: { slug: 'h6-flow', quantity: 4 } } }],
	}));
	assert.equal(stale.activeId, '2');
	assert.equal(stale.builds[0].name, 'Build 1');
	assert.deepEqual(stale.builds[0].parts, { cases: { slug: 'h6-flow', quantity: 4 } });

	const state = addBuild(pick(initialState(), 'memory', 'Flare X5 32 GB'));
	assert.deepEqual(deserialize(serialize(state)), state);
});

test('chips, match modes and sorting follow the catalogue', () => {
	const expected = {
		processors: ['AM5', 'LGA1700', '125 W', '8C / 16T', '96 MB L3', '120 W', '6C / 12T', '38 MB cache', '65 W', '20C / 28T', '33 MB cache', '14C / 20T', '24 MB cache'],
		graphics: ['16 GB GDDR6', '12 GB GDDR6X', '220 W', '263 W', '8 GB GDDR6', '160 W', '190 W'],
		motherboards: ['AM5', 'LGA1700'],
		memory: ['2×16 GB', '6000 MT/s', 'CL30', 'CL36', '6400 MT/s', '2×32 GB'],
		storage: ['2 TB', '1 TB'],
		power: ['80 PLUS Gold', '850 W', '80 PLUS Platinum', '750 W', '1000 W'],
		cases: ['Walnut front panel', 'Dual-chamber', 'Airflow front panel', 'Mesh front panel'],
		cooling: ['2×120 mm', 'AIO liquid cooler', 'DUAL TOWER', 'Dual-tower air cooler', '2×140 mm', '240', '280'],
	};
	for (const slot of slots) {
		assert.deepEqual(slotChips(products.filter((product) => product.category === slot.id)), expected[slot.id]);
	}
	const processors = products.filter((product) => product.category === 'processors');
	const memory = products.filter((product) => product.category === 'memory');
	assert.deepEqual(names(filterParts(processors, { query: '', chips: ['AM5', '125 W'], mode: 'all', sort: 'default' })), []);
	assert.deepEqual(names(filterParts(processors, { query: '', chips: ['AM5', '125 W'], mode: 'any', sort: 'default' })), names(processors));
	assert.deepEqual(names(filterParts(processors, { query: 'intel', chips: [], mode: 'all', sort: 'default' })), ['Core i7-14700K', 'Core i5-14600K']);
	assert.deepEqual(names(filterParts(processors, { query: 'intel', chips: ['AM5'], mode: 'all', sort: 'default' })), []);
	assert.deepEqual(names(filterParts(memory, { query: '芝奇', chips: [], mode: 'all', sort: 'default' })), ['Flare X5 32 GB', 'Trident Z5 Neo RGB 32 GB']);
	assert.deepEqual(names(filterParts(memory, { query: '', chips: [], mode: 'all', sort: 'price-asc' })), ['Flare X5 32 GB', 'Vengeance RGB 32 GB', 'Trident Z5 Neo RGB 32 GB', 'Fury Beast 64 GB']);
	assert.deepEqual(partChips(processors[0]).includes('AM5'), true);
});

test('no rule changes its input or the catalogue', () => {
	const catalogue = snapshot(products);
	const state = pick(initialState(), 'memory', 'Flare X5 32 GB');
	const before = snapshot(state);
	const results = [
		choosePart(state, 'processors', slug('Ryzen 5 7600')),
		setQuantity(state, 'memory', 3),
		removePart(state, 'memory'),
		addBuild(state),
		renameBuild(state, 'Office'),
		switchBuild(state, '1'),
		deleteBuild(state),
		restoreShared(state, { cases: { slug: 'h6-flow', quantity: 1 } }),
	];
	assert.deepEqual(state, before);
	assert.deepEqual(products, catalogue);
	assert.equal(results.length, 8);
	const parts = products.filter((product) => product.category === 'memory');
	filterParts(parts, { query: 'rgb', chips: ['CL30'], mode: 'any', sort: 'price-desc' });
	assert.deepEqual(parts.map((product) => product.name), names(products.filter((product) => product.category === 'memory')));
	assert.equal(productSearchText(products[0]).includes(products[0].name), true);
});

test('a whole-HKD price with no digits uses the zero fallback', () => {
	assert.equal(parsePrice('Price unavailable'), 0);
});

const savedMemory = { slug: 'flare-x5-32-gb', quantity: 3 };

test('share encoding drops foreign slugs and decoding rejects partial numbers', () => {
	const build = { ...activeBuild(initialState()), parts: { processors: savedMemory, memory: savedMemory } };
	assert.deepEqual([...new URLSearchParams(encodeShare(build)).keys()], ['memory']);
	assert.equal(decodeShare('?memory=flare-x5-32-gb*2junk').memory.quantity, 1);
});

test('saved builds keep the first record for each duplicate ID', () => {
	const state = deserialize(JSON.stringify({
		activeId: '2',
		builds: [
			{ id: '2', name: 'First saved build', parts: { memory: savedMemory } },
			{ id: '2', name: 'Duplicate', parts: {} },
			{ id: '3', name: 'Other build', parts: {} },
		],
	}));
	assert.deepEqual(state.builds.map((build) => build.id), ['2', '3']);
	assert.equal(activeBuild(state).name, 'First saved build');
	assert.deepEqual(activeBuild(state).parts.memory, savedMemory);
});

test('legacy quantities are restored by value and empty identifiers are ignored', () => {
	const state = deserialize(JSON.stringify({
		activeId: '',
		builds: [
			{ id: '', name: 'Broken', parts: {} },
			{ id: '2', name: 'Saved', parts: { memory: { ...savedMemory, quantity: '3' } } },
		],
	}));
	assert.equal(state.activeId, '2');
	assert.equal(state.builds.length, 1);
	assert.equal(activeBuild(state).parts.memory.quantity, 3);
});
