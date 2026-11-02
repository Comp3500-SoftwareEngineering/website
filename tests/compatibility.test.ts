import { describe, expect, test } from 'bun:test';
import { products } from '../src/data/products';
import type { Product } from '../src/data/products';
import { checkBuild } from '../src/lib/check-build';
import { FIELD_ORDER, PRESETS, formatTotal, presetTotal, resolvePreset } from '../src/lib/part-advice';
import type { BuildField } from '../src/lib/part-advice';
import { SUITABLE_SUFFIX, isSuitable } from '../src/lib/suitable-parts';
import {
	CHASSIS_RULE,
	COOLER_NOTE,
	HEADROOM_WATTS,
	MESSAGES,
	MEMORY_RULE,
	POWER_RULE,
	SOCKET_RULE,
	STORAGE_RULE,
	chassisSizeDiffers,
	memoryGenerationDiffers,
	powerIsShort,
	requiredPower,
	storageNotM2,
} from '../src/lib/compatibility-rules';

const find = (name: string): Product => {
	const product = products.find((item) => item.name === name);
	if (!product) throw new Error(`找不到零件：${name}`);
	return product;
};

const build = (cpu: string, board: string, gpu: string, psu: string) =>
	checkBuild({ cpu: find(cpu), board: find(board), gpu: find(gpu), psu: find(psu) });

const base = () => ({
	cpu: find('Ryzen 7 7800X3D'),
	board: find('B650 Steel WiFi'),
	gpu: find('GeForce RTX 4070 SUPER'),
	psu: find('RM850e'),
});

describe('check build', () => {
	test('passes the AM5 reference configuration', () => {
		const result = build('Ryzen 7 7800X3D', 'B650 Steel WiFi', 'GeForce RTX 4070 SUPER', 'RM850e');

		expect(result.status).toBe('pass');
		expect(result.warnings).toEqual([]);
		expect(result.requiredPower).toBe(120 + 220 + HEADROOM_WATTS);
		expect(result.ratedPower).toBe(850);
	});

	test('warns about the socket only when the sockets differ', () => {
		const result = build('Ryzen 7 7800X3D', 'Z790 AORUS ELITE AX', 'GeForce RTX 4060 Ti', 'RM850e');

		expect(result.status).toBe('conflict');
		expect(result.socketConflict).toBe(true);
		expect(result.powerConflict).toBe(false);
		expect(result.warnings).toEqual([MESSAGES.socket]);
	});

	test('warns about the power only when the PSU is short', () => {
		const result = build('Core i7-14700K', 'MAG B760 TOMAHAWK WIFI', 'Radeon RX 7800 XT', 'MAG A750GL PCIE5');

		expect(result.status).toBe('conflict');
		expect(result.socketConflict).toBe(false);
		expect(result.powerConflict).toBe(true);
		expect(result.requiredPower).toBe(125 + 263 + HEADROOM_WATTS);
		expect(result.ratedPower).toBe(750);
		expect(result.warnings).toEqual([MESSAGES.power]);
	});

	test('reports both warnings together', () => {
		const result = build('Ryzen 7 7800X3D', 'MAG B760 TOMAHAWK WIFI', 'Radeon RX 7800 XT', 'MAG A750GL PCIE5');

		expect(result.status).toBe('conflict');
		expect(result.socketConflict).toBe(true);
		expect(result.powerConflict).toBe(true);
		expect(result.warnings).toEqual([MESSAGES.socket, MESSAGES.power]);
	});

	test('accepts a power supply exactly equal to the required power', () => {
		expect(powerIsShort(740, 740)).toBe(false);
		expect(powerIsShort(739, 740)).toBe(true);
	});

	test('adds the 400 W headroom to the CPU and GPU wattage', () => {
		expect(HEADROOM_WATTS).toBe(400);
		expect(requiredPower(125, 263)).toBe(788);
	});

	test('does not change the catalogue', () => {
		const before = products.map((product) => JSON.stringify(product));
		build('Ryzen 7 7800X3D', 'MAG B760 TOMAHAWK WIFI', 'Radeon RX 7800 XT', 'MAG A750GL PCIE5');
		const after = products.map((product) => JSON.stringify(product));

		expect(after).toEqual(before);
	});

	test('offers every catalogue part in one of the eight groups', () => {
		const kinds = ['cpu', 'board', 'gpu', 'psu', 'ram', 'storage', 'case', 'cooler'];
		const offered = kinds.flatMap((kind) => products.filter((product) => product.kind === kind));

		expect(products.length).toBe(32);
		expect(offered.length).toBe(products.length);
		expect(new Set(offered.map((product) => product.name)).size).toBe(32);
	});

	test('raises no warning when the optional parts are left unset', () => {
		const result = checkBuild(base());

		expect(result.status).toBe('pass');
		expect(result.warnings).toEqual([]);
		expect(result.notes).toEqual([]);
	});

	test('passes a full build with all eight parts', () => {
		const result = checkBuild({
			...base(),
			ram: find('Flare X5 32 GB'),
			storage: find('990 PRO 2 TB'),
			chassis: find('North Mid-Tower'),
			cooler: find('Liquid Freezer III 240'),
		});

		expect(result.status).toBe('pass');
		expect(result.warnings).toEqual([]);
		expect(result.notes).toEqual([COOLER_NOTE]);
	});

	test('checks the memory generation against the motherboard', () => {
		expect(memoryGenerationDiffers('DDR5', 'DDR5')).toBe(false);
		expect(memoryGenerationDiffers('DDR4', 'DDR5')).toBe(true);

		const result = checkBuild({ ...base(), ram: find('Fury Beast 64 GB') });
		expect(result.memoryConflict).toBe(false);
	});

	test('checks that the drive uses M.2', () => {
		expect(storageNotM2('M.2 2280')).toBe(false);
		expect(storageNotM2('SATA 2.5')).toBe(true);

		const result = checkBuild({ ...base(), storage: find('Crucial T500 1 TB') });
		expect(result.storageConflict).toBe(false);
	});

	test('checks the case size against the board size', () => {
		expect(chassisSizeDiffers('ATX', 'ATX')).toBe(false);
		expect(chassisSizeDiffers('ITX', 'ATX')).toBe(true);

		const result = checkBuild({ ...base(), chassis: find('LANCOOL 216') });
		expect(result.chassisConflict).toBe(false);
	});

	test('claims no rule for the cooler', () => {
		const result = checkBuild({ ...base(), cooler: find('Kraken 280 RGB') });

		expect(result.status).toBe('pass');
		expect(result.warnings).toEqual([]);
		expect(result.notes).toEqual([COOLER_NOTE]);
	});

	test('keeps the rule wording in one place', () => {
		expect(SOCKET_RULE).toContain('插槽');
		expect(POWER_RULE).toContain(`${HEADROOM_WATTS} W`);
		expect(MEMORY_RULE).toContain('記憶體');
		expect(STORAGE_RULE).toContain('M.2');
		expect(CHASSIS_RULE).toContain('尺寸');
		expect(MESSAGES.memory).toContain('記憶體');
	});
});

describe('part advice', () => {
	test('offers three sets with different ids and labels', () => {
		expect(PRESETS.length).toBe(3);
		expect(new Set(PRESETS.map((preset) => preset.id)).size).toBe(3);
		expect(new Set(PRESETS.map((preset) => preset.label)).size).toBe(3);
	});

	test('classes the sets by performance, high first', () => {
		expect(PRESETS.map((preset) => preset.label)).toEqual(['高性能', '中性能', '低性能']);
	});

	test('names a part of the right kind for all eight groups', () => {
		for (const preset of PRESETS) {
			const resolved = resolvePreset(preset, products);

			for (const field of FIELD_ORDER) {
				const product = products[resolved[field].index];
				expect(product.name).toBe(preset.parts[field].name);
				expect(product.kind).toBe(field);
				expect(resolved[field].reason.length).toBeGreaterThan(0);
			}
		}
	});

	test('gives a set that passes every rule', () => {
		for (const preset of PRESETS) {
			const resolved = resolvePreset(preset, products);
			const result = checkBuild({
				cpu: products[resolved.cpu.index],
				board: products[resolved.board.index],
				gpu: products[resolved.gpu.index],
				psu: products[resolved.psu.index],
				ram: products[resolved.ram.index],
				storage: products[resolved.storage.index],
				chassis: products[resolved.case.index],
				cooler: products[resolved.cooler.index],
			});

			expect(result.status).toBe('pass');
			expect(result.warnings).toEqual([]);
		}
	});

	test('totals the eight catalogue prices', () => {
		const totals = PRESETS.map((preset) => presetTotal(preset, products));

		expect(totals).toEqual([14592, 12792, 8892]);
		expect(formatTotal(totals[0])).toBe('HK$ 14,592');
	});

	test('rejects a suggested set when a named part is missing from the catalogue', () => {
		const preset = PRESETS[0];
		const missingName = preset.parts.storage.name;
		const catalogue = products.filter((product) => product.name !== missingName);

		expect(() => resolvePreset(preset, catalogue)).toThrow(`建議配置缺少零件：${missingName}`);
		expect(() => presetTotal(preset, catalogue)).toThrow(`建議配置缺少零件：${missingName}`);
	});

	test('keeps the AM5 processor away from the LGA1700 board in every set', () => {
		for (const preset of PRESETS) {
			const resolved = resolvePreset(preset, products);
			const cpu = products[resolved.cpu.index];
			const board = products[resolved.board.index];

			expect(cpu.socket).toBe(board.socket);
		}
	});

	test('does not offer a Radeon RX 7800 XT behind a 750 W supply', () => {
		for (const preset of PRESETS) {
			const resolved = resolvePreset(preset, products);
			const gpu = products[resolved.gpu.index];
			const psu = products[resolved.psu.index];
			const cpu = products[resolved.cpu.index];

			if (gpu.name === 'Radeon RX 7800 XT') {
				expect(psu.wattage).toBeGreaterThanOrEqual((cpu.wattage ?? 0) + (gpu.wattage ?? 0) + HEADROOM_WATTS);
			}
		}
	});
});

describe('suitable marks', () => {
	const ofKind = (kind: Product['kind']) => products.filter((product) => product.kind === kind);
	const marked = (field: BuildField, selection: Record<string, Product>) =>
		ofKind(field)
			.filter((product) => isSuitable(field, product, selection))
			.map((product) => product.name);

	test('writes the mark as (合適)', () => {
		expect(SUITABLE_SUFFIX).toBe('(合適)');
	});

	test('marks only the boards on the selected processor socket', () => {
		expect(marked('board', { cpu: find('Ryzen 7 7800X3D') })).toEqual([
			'B650 Steel WiFi',
			'TUF GAMING B650-PLUS WIFI',
		]);

		expect(marked('board', { cpu: find('Core i5-14600K') })).toEqual([
			'MAG B760 TOMAHAWK WIFI',
			'Z790 AORUS ELITE AX',
		]);
	});

	test('marks no board until a processor is chosen', () => {
		expect(ofKind('board').some((board) => isSuitable('board', board, {}))).toBe(false);
	});

	test('marks only the supplies that cover the processor and card', () => {
		const selection = { cpu: find('Ryzen 7 7800X3D'), gpu: find('Radeon RX 7800 XT') };

		expect(marked('psu', selection)).toEqual(['RM850e', 'Straight Power 12', 'FOCUS GX-1000']);
	});

	test('marks a 750 W supply once the processor is the low-power one', () => {
		const selection = { cpu: find('Ryzen 5 7600'), gpu: find('Radeon RX 7800 XT') };

		expect(marked('psu', selection)).toContain('MAG A750GL PCIE5');
	});

	test('marks no graphics card or supply before both become decidable', () => {
		const cpu = find('Ryzen 7 7800X3D');

		expect(ofKind('gpu').some((gpu) => isSuitable('gpu', gpu, { cpu }))).toBe(false);
		expect(ofKind('psu').some((psu) => isSuitable('psu', psu, { cpu }))).toBe(false);
	});

	test('marks every M.2 drive and no cooler', () => {
		for (const drive of ofKind('storage')) expect(isSuitable('storage', drive, {})).toBe(true);
		for (const cooler of ofKind('cooler')) expect(isSuitable('cooler', cooler, {})).toBe(false);
	});

	test('marks memory and a case only once a board is chosen', () => {
		const ram = find('Flare X5 32 GB');
		const chassis = find('4000D Airflow');

		expect(isSuitable('ram', ram, {})).toBe(false);
		expect(isSuitable('case', chassis, {})).toBe(false);

		const board = find('B650 Steel WiFi');
		expect(isSuitable('ram', ram, { board })).toBe(true);
		expect(isSuitable('case', chassis, { board })).toBe(true);
	});

	test('leaves the parts of every suggested set marked, except the cooler', () => {
		for (const preset of PRESETS) {
			const resolved = resolvePreset(preset, products);
			const selection = Object.fromEntries(
				FIELD_ORDER.map((field) => [field, products[resolved[field].index]]),
			) as Record<string, Product>;

			for (const field of FIELD_ORDER) {
				if (field === 'cooler') continue;
				expect(isSuitable(field, selection[field], selection)).toBe(true);
			}
		}
	});
});
