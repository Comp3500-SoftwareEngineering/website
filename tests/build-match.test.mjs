import assert from 'node:assert/strict';
import { test } from 'node:test';
import { products, productSlug } from '../src/data/products.ts';
import { evaluateBuild, evaluateFacts, filterOptions, productFits } from '../src/lib/build-match.ts';
import { activeBuild, choosePart, initialState, setQuantity, slotParts } from '../src/lib/custom-build.ts';

const slug = (name) => productSlug(products.find((product) => product.name === name));
const pick = (state, category, name) => choosePart(state, category, slug(name));
const names = (list) => list.map((product) => product.name);
const boards = products.filter((product) => product.category === 'motherboards');
const supplies = products.filter((product) => product.category === 'power');

test('an AM5 processor limits motherboards to AM5', () => {
	const state = pick(initialState(), 'processors', 'AMD Ryzen 7 7800X3D');
	const build = activeBuild(state);
	assert.deepEqual(names(filterOptions('motherboards', build, boards)), ['B650 Steel WiFi', 'ASUS TUF GAMING B650-PLUS WIFI']);
	assert.equal(productFits(boards.find((product) => product.name === 'MAG B760 TOMAHAWK WIFI'), build), false);
});

test('a socket mismatch stays selected and warns', () => {
	let state = pick(initialState(), 'processors', 'AMD Ryzen 7 7800X3D');
	state = pick(state, 'motherboards', 'MAG B760 TOMAHAWK WIFI');
	const build = activeBuild(state);
	assert.equal(build.parts.processors.slug, slug('AMD Ryzen 7 7800X3D'));
	assert.equal(build.parts.motherboards.slug, slug('MAG B760 TOMAHAWK WIFI'));
	const result = evaluateBuild(build);
	assert.equal(result.status, 'needs_attention');
	assert.equal(result.warnings.some((item) => item.ruleId === 'R1' && item.message.includes('AM5') && item.message.includes('LGA1700')), true);
});

test('DDR5 memory on a DDR4 board warns', () => {
	const result = evaluateFacts({
		motherboards: { name: 'DDR4 Board', socket: 'AM5', memoryGeneration: 'DDR4', formFactor: 'ATX', m2Slots: 2 },
		memory: { name: 'Flare X5 32 GB', memoryGeneration: 'DDR5' },
	});
	assert.equal(result.warnings.some((item) => item.ruleId === 'R3' && item.message.includes('DDR5') && item.message.includes('DDR4')), true);
});

test('a low-wattage supply warns against a high-draw processor and graphics card', () => {
	let state = pick(initialState(), 'processors', 'AMD Ryzen 7 7800X3D');
	state = pick(state, 'graphics', 'Radeon RX 7800 XT');
	state = pick(state, 'power', 'MAG A750GL PCIE5');
	const result = evaluateBuild(activeBuild(state));
	assert.equal(result.warnings.some((item) => item.ruleId === 'R2'), true);
	assert.deepEqual(
		names(filterOptions('power', activeBuild(pick(pick(initialState(), 'processors', 'AMD Ryzen 7 7800X3D'), 'graphics', 'Radeon RX 7800 XT')), supplies)),
		['RM850e', 'Straight Power 12', 'FOCUS GX-1000'],
	);
});

test('a matching build is compatible and a cooler is only a note', () => {
	let state = initialState();
	for (const [category, name] of [
		['processors', 'AMD Ryzen 7 7800X3D'],
		['graphics', 'ASUS TUF Gaming GeForce RTX 4070 SUPER'],
		['motherboards', 'B650 Steel WiFi'],
		['memory', 'Flare X5 32 GB'],
		['storage', 'Samsung 990 PRO 2 TB'],
		['power', 'RM850e'],
		['cases', 'Fractal Design North Mid-Tower'],
		['cooling', 'Liquid Freezer III 240'],
	]) state = pick(state, category, name);
	const result = evaluateBuild(activeBuild(state));
	assert.equal(result.status, 'compatible');
	assert.deepEqual(result.warnings.map((item) => item.ruleId), ['R6']);
});

test('M.2 storage and an oversized board warn', () => {
	const storage = evaluateFacts({
		motherboards: { name: 'No M.2', socket: 'AM5', memoryGeneration: 'DDR5', formFactor: 'ATX', m2Slots: 0 },
		storage: { name: 'Samsung 990 PRO 2 TB', storageInterface: 'M.2' },
	});
	assert.equal(storage.warnings.some((item) => item.ruleId === 'R4'), true);

	const fit = evaluateFacts({
		motherboards: { name: 'ATX Board', formFactor: 'ATX' },
		cases: { name: 'Mini Case', supportedFormFactors: ['ITX', 'mATX'] },
	});
	assert.equal(fit.warnings.some((item) => item.ruleId === 'R5'), true);
});

test('empty and partial builds are incomplete', () => {
	assert.equal(evaluateBuild(activeBuild(initialState())).status, 'incomplete');
	const state = pick(initialState(), 'processors', 'AMD Ryzen 7 7800X3D');
	assert.equal(evaluateBuild(activeBuild(state)).status, 'incomplete');
});

test('two processors warn without removing the extra unit from the build', () => {
	let state = pick(initialState(), 'processors', 'AMD Ryzen 7 7800X3D');
	state = pick(state, 'motherboards', 'B650 Steel WiFi');
	state = setQuantity(state, 'processors', 2);
	const build = activeBuild(state);
	const result = evaluateBuild(build);
	assert.equal(build.parts.processors.quantity, 2);
	assert.equal(result.status, 'needs_attention');
	assert.ok(result.warnings.some((item) => item.ruleId === 'R7' && item.slotIds.includes('processors')));
});

test('power checks count every selected graphics card', () => {
	let state = pick(initialState(), 'processors', 'AMD Ryzen 7 7800X3D');
	state = pick(state, 'graphics', 'ASUS TUF Gaming GeForce RTX 4070 SUPER');
	state = pick(state, 'power', 'RM850e');
	assert.equal(evaluateBuild(activeBuild(state)).status, 'incomplete');
	state = setQuantity(state, 'graphics', 9);
	const result = evaluateBuild(activeBuild(state));
	assert.equal(result.status, 'needs_attention');
	assert.ok(result.warnings.some((item) => item.ruleId === 'R2' && item.message.includes('2100 W')));
	assert.equal(productFits(products.find((product) => product.category === 'graphics'), activeBuild(state)), false);
});

test('M.2 quantities must fit the motherboard, including the picker preview', () => {
	let state = pick(initialState(), 'motherboards', 'MAG B760 TOMAHAWK WIFI');
	state = pick(state, 'storage', 'Kingston KC3000 1 TB');
	state = setQuantity(state, 'storage', 3);
	assert.equal(evaluateBuild(activeBuild(state)).status, 'incomplete');
	state = setQuantity(state, 'storage', 4);
	assert.ok(evaluateBuild(activeBuild(state)).warnings.some((item) => item.ruleId === 'R4'));
	const drive = products.find((product) => product.name === 'Kingston KC3000 1 TB');
	assert.equal(productFits(drive, activeBuild(state)), false);
	state = pick(state, 'motherboards', 'Z790 AORUS ELITE AX');
	assert.equal(evaluateBuild(activeBuild(state)).status, 'incomplete');
});

const warnings = (rule, facts) => evaluateFacts(facts).warnings.filter((warning) => warning.ruleId === rule);

test('PSU warnings use both quantities and require a known nonzero draw', () => {
	for (const power of slotParts('power')) {
		for (const cpu of slotParts('processors')) {
			for (const graphics of slotParts('graphics')) {
				for (const cpuQuantity of [1, 2, 9]) {
					for (const gpuQuantity of [1, 2, 9]) {
						const draw = cpu.match.wattage * cpuQuantity + graphics.match.wattage * gpuQuantity;
						assert.equal(warnings('R2', {
							processors: { ...cpu.match, name: cpu.name, quantity: cpuQuantity },
							graphics: { ...graphics.match, name: graphics.name, quantity: gpuQuantity },
							power: { ...power.match, name: power.name },
						}).length, Number(power.match.wattage < draw + 400));
					}
				}
			}
		}
	}
	assert.equal(warnings('R2', { power: { name: '300 W PSU', wattage: 300 } }).length, 0);
});

test('compatibility warns when either memory generation or M.2 slot count is unknown', () => {
	for (const [memoryGeneration, boardGeneration] of [[undefined, 'DDR5'], ['DDR5', undefined]]) {
		const result = warnings('R3', {
			memory: { name: 'Memory', memoryGeneration },
			motherboards: { name: 'Board', memoryGeneration: boardGeneration },
		});
		assert.equal(result[0]?.severity, 'error');
	}
	const result = warnings('R4', {
		storage: { name: 'Drive', storageInterface: 'M.2', quantity: 1 },
		motherboards: { name: 'Board' },
	});
	assert.equal(result[0]?.severity, 'error');
});

test('cooler notes point to the selected case and extra coolers get their own error', () => {
	const facts = { cooling: { name: 'Cooler', quantity: 2 }, cases: { name: 'Case' } };
	assert.deepEqual(warnings('R6', facts)[0]?.slotIds, ['cooling', 'cases']);
	assert.deepEqual(warnings('R7', facts)[0]?.slotIds, ['cooling']);
});

test('picker accepts an unrelated slot despite an existing error and filters mixed-category inputs', () => {
	let state = choosePart(initialState(), 'processors', 'amd-ryzen-7-7800x3d');
	state = choosePart(state, 'motherboards', 'mag-b760-tomahawk-wifi');
	const build = activeBuild(state);
	const storage = slotParts('storage')[0];
	const cooler = slotParts('cooling')[0];
	assert.equal(productFits(cooler, build), true);
	assert.deepEqual(filterOptions('storage', build, [cooler, storage]), [storage]);
});
