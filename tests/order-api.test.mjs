import { afterEach, expect, test } from 'bun:test';
import { orderApi, orderStatusLabel } from '../src/lib/order-api';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const order = (n, status) => ({ orderId: `ORD-${String(n).repeat(32)}`, userId: 'u', createdAt: '2026-12-04T00:00:00Z', status, total: 1, items: [] });

test('an order with a status this page does not know does not hide the history', async () => {
	globalThis.fetch = async () => Response.json({ orders: [order(1, 'accepted'), order(2, 'pending')] });
	const orders = await orderApi('http://api.test', 't').listMine(new AbortController().signal);
	expect(orders.map((value) => orderStatusLabel(value.status))).toEqual(['Unknown', 'Pending']);
});

test('only known statuses get their own label', () => {
	expect(orderStatusLabel('cancelled')).toBe('Cancelled');
	expect(orderStatusLabel('constructor')).toBe('Unknown');
});
