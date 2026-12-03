import { expect, test } from 'bun:test';
import catalogue from '../src/data/catalogue.json';
import { createStaffDemo, previewStockChange } from '../src/lib/staff-demo.ts';
import fixture from './fixtures/staff-data.json';

const fresh = () => createStaffDemo(structuredClone(fixture));

test('inventory includes every catalogue part and can receive stock for an unseeded part', () => {
	const demo = fresh();
	expect(demo.inventory.map(({ product }) => product.slug)).toEqual(catalogue.products.map(({ slug }) => slug));

	const slug = 'fractal-design-north-mid-tower';
	const item = demo.stock(slug);
	expect([item.onHand, item.reserved]).toEqual([0, 0]);
	expect(demo.updateStock(slug, 'receive', 3, 'Delivery')).toBe(true);
	expect(item.onHand).toBe(3);
	expect(item.movements[0].label).toBe('Received · Delivery');
});

test('shipping needs a complete pick and updates physical and reserved stock once', () => {
	const demo = fresh();
	const order = demo.orders.find((item) => item.id === 'SO-1048');
	const [ram, ssd] = order.lines;
	const stock = demo.stock(ram.slug);
	const starting = stock.onHand;
	expect(demo.reserve(order)).toBe(true);
	expect(demo.reserve(order)).toBe(false);
	expect(stock.onHand).toBe(starting);
	expect(stock.reserved).toBe(2);
	expect(demo.pick(order, ram, 1)).toBe(true);
	expect(demo.pick(order, ssd, 1)).toBe(true);
	expect(demo.ship(order, 'SF Express', 'DEMO-1048')).toBe(false);

	expect(demo.pick(order, ram, 2)).toBe(true);
	expect(demo.ship(order, 'SF Express', '   ')).toBe(false);
	expect(demo.ship(order, 'SF Express', 'DEMO-1048')).toBe(true);
	expect(demo.ship(order, 'SF Express', 'DEMO-1048')).toBe(false);
	expect(demo.cancel(order)).toBe(false);
	expect([stock.onHand, stock.reserved]).toEqual([starting - 2, 0]);
	expect(stock.movements.map(({ label, orderId }) => [label, orderId])).toEqual([
		['Shipped', order.id], ['Reserved for order', order.id],
	]);
});

test('stock shortages leave inventory intact and cancellation releases reservations', () => {
	const demo = fresh();
	const order = demo.orders.find((item) => item.id === 'SO-1047');
	const [gpu] = order.lines;
	const stock = demo.stock(gpu.slug);
	expect(demo.shortage(gpu)).toBe(1);
	expect(demo.reserve(order)).toBe(false);
	expect(stock.movements).toEqual([]);

	expect(demo.updateStock(gpu.slug, 'receive', 1, 'Delivery')).toBe(true);
	expect(demo.reserve(order)).toBe(true);
	expect(previewStockChange(stock, 'decrease', 1)).toEqual({ error: 'Only 0 unreserved units can be removed.' });
	expect(demo.updateStock(gpu.slug, 'decrease', 1, 'Stocktake')).toBe(false);
	expect(demo.cancel(order)).toBe(true);
	expect([stock.onHand, stock.reserved]).toEqual([2, 0]);
	expect(stock.movements.map(({ label }) => label)).toEqual([
		'Reservation released', 'Reserved for order', 'Received · Delivery',
	]);
});

test('stock preview leaves counts untouched and saving uses the selected operation', () => {
	const demo = fresh();
	const slug = 'flare-x5-32-gb';
	const stock = demo.stock(slug);
	const order = demo.orders.find((item) => item.id === 'SO-1048');
	expect(demo.reserve(order)).toBe(true);

	expect(previewStockChange(stock, 'receive', 4)).toEqual({ onHand: 12, available: 10, delta: 4 });
	expect([stock.onHand, stock.reserved]).toEqual([8, 2]);
	expect(demo.updateStock(slug, 'receive', 4, '')).toBe(true);
	expect(demo.updateStock(slug, 'increase', 1.5, 'Stocktake')).toBe(false);
	expect(demo.updateStock(slug, 'increase', 1, '  ')).toBe(false);
	expect(demo.updateStock(slug, 'increase', 1, 'Stocktake')).toBe(true);
	expect(previewStockChange(stock, 'decrease', 11)).toEqual({ onHand: 2, available: 0, delta: -11 });
	expect(demo.updateStock(slug, 'decrease', 11, 'Damaged items')).toBe(true);
	expect([stock.onHand, stock.reserved]).toEqual([2, 2]);
	expect(stock.movements[0]).toMatchObject({ label: 'Count adjusted · Damaged items', onHand: -11, reserved: 0 });
});
