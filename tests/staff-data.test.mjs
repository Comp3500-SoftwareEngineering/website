import { expect, test } from 'bun:test';
import seed from '../backend/internal/staff/seed.json';
import { createStaffDemo } from '../src/lib/staff-demo.ts';
import { StaffConflict, staffStore } from '../src/lib/staff-store.ts';
import { products, productSlug } from '../src/data/products.ts';

const copy = () => structuredClone(seed);

test('the portal shows exactly what the stored data holds, with real catalogue parts', () => {
	const demo = createStaffDemo(copy());
	expect(demo.orders.map((order) => order.id)).toEqual(['SO-1048', 'SO-1046', 'SO-1045']);
	expect(demo.inventory.map(({ product }) => productSlug(product)).sort()).toEqual(seed.stock.map((item) => item.slug).sort());
	for (const { product } of demo.inventory) expect(products.some((part) => part.name === product.name)).toBe(true);
	expect(demo.snapshot()).toEqual(seed);
});

test('work done in the portal survives saving and loading again', () => {
	const demo = createStaffDemo(copy());
	const order = demo.orders.find((item) => item.id === 'SO-1048');
	expect(demo.reserve(order)).toBe(true);
	expect(demo.addNote(order, 'Pack today')).toBe(true);
	const stored = JSON.parse(JSON.stringify(demo.snapshot()));
	const again = createStaffDemo(stored);
	expect(again.snapshot()).toEqual(stored);
	expect(again.orders.find((item) => item.id === 'SO-1048').state.status).toBe('reserved');
	expect(again.stock('flare-x5-32-gb').reserved).toBe(2);
});

test('loading does not change the object it was given', () => {
	const given = copy();
	const demo = createStaffDemo(given);
	demo.reserve(demo.orders.find((item) => item.id === 'SO-1048'));
	expect(given).toEqual(seed);
});

test('stock for a part the catalogue no longer has is hidden but never lost', () => {
	const data = copy();
	data.stock.push({ slug: 'retired-part', onHand: 3, reserved: 0, movements: [] });
	const demo = createStaffDemo(data);
	expect(demo.stock('retired-part')).toBeUndefined();
	expect(demo.snapshot().stock.find((item) => item.slug === 'retired-part').onHand).toBe(3);
});

test('movement history cannot grow without bound', () => {
	const demo = createStaffDemo(copy());
	for (let i = 0; i < 600; i++) demo.updateStock('flare-x5-32-gb', 'receive', 1, '');
	expect(demo.stock('flare-x5-32-gb').movements.length).toBe(500);
});

function api() {
	let version = 1;
	let data = copy();
	const calls = [];
	const reply = (status, body) => new Response(JSON.stringify(body), { status });
	const fetch = async (url, init) => {
		calls.push([init.method, url, init.headers]);
		if (init.method === 'GET') return reply(200, { version, data });
		if (init.method === 'DELETE') { data = copy(); return reply(200, { version: ++version, data }); }
		if (init.headers['If-Match'] !== `"${version}"`) return reply(412, { error: 'version_conflict', version });
		data = JSON.parse(init.body).data;
		return reply(200, { version: ++version });
	};
	return { fetch, calls, changeElsewhere: () => version++ };
}
const client = (server, token = 'token') => staffStore({ baseUrl: 'http://api.test', getToken: async () => token, fetch: server.fetch });

test('saving sends the version that was loaded, then the one it got back', async () => {
	const server = api();
	const store = client(server);
	const data = await store.load();
	await store.save(data);
	await store.save(data);
	expect(server.calls.map(([method, url]) => `${method} ${url}`)).toEqual(['GET', 'PUT', 'PUT'].map((method) => `${method} http://api.test/v1/staff/data`));
	expect(server.calls.slice(1).map(([, , headers]) => headers['If-Match'])).toEqual(['"1"', '"2"']);
	expect(server.calls.every(([, , headers]) => headers.Authorization === 'Bearer token')).toBe(true);
});

test('a save over someone else’s change is a conflict, and saving again needs a fresh load', async () => {
	const server = api();
	const store = client(server);
	const data = await store.load();
	server.changeElsewhere();
	await expect(store.save(data)).rejects.toBeInstanceOf(StaffConflict);
	await expect(store.save(data)).rejects.toBeInstanceOf(StaffConflict);
	await store.load();
	await store.save(data);
});

test('reset returns the sample and adopts its version', async () => {
	const server = api();
	const store = client(server);
	await store.load();
	const data = await store.reset();
	expect(data).toEqual(seed);
	await store.save(data);
});

test('without a token or on a refusal nothing is pretended', async () => {
	const server = api();
	await expect(client(server, null).load()).rejects.toThrow(/sign/i);
	expect(server.calls.length).toBe(0);
	await expect(staffStore({ baseUrl: 'x', getToken: async () => 't', fetch: async () => new Response('{}', { status: 403 }) }).load()).rejects.toThrow(/403/);
});
