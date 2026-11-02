import { describe, expect, test } from 'bun:test';
import { products } from '../src/data/products';
import type { Product } from '../src/data/products';
import { checkBuild } from '../src/lib/check-build';
import { HEADROOM_WATTS, MESSAGES, powerIsShort, requiredPower } from '../src/lib/compatibility-rules';

const find = (name: string): Product => {
	const product = products.find((item) => item.name === name);
	if (!product) throw new Error(`找不到零件：${name}`);
	return product;
};

const build = (cpu: string, board: string, gpu: string, psu: string) =>
	checkBuild({ cpu: find(cpu), board: find(board), gpu: find(gpu), psu: find(psu) });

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
});
