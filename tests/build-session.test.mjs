import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BuildSession } from '../src/lib/build-session.ts';
import { MAX_QUANTITY, activeBuild, choosePart, deserialize, serialize, setQuantity } from '../src/lib/custom-build.ts';
import { products, productSlug } from '../src/data/products.ts';
import { memoryBuildStorage } from './helpers/build-storage.mjs';

const pickCpu = (state) => choosePart(state, 'processors', 'ryzen-5-7600');
const pickMemory = (state) => choosePart(state, 'memory', 'flare-x5-32-gb');

test('every product and quantity survives a save without Web Locks (588bf89)', async () => {
	for (const product of products) for (let quantity = 1; quantity <= MAX_QUANTITY; quantity++) {
		const storage = memoryBuildStorage();
		const session = new BuildSession(storage);
		await session.ready;
		const draft = setQuantity(choosePart(session.state, product.category, productSlug(product)), product.category, quantity);
		assert.equal(await session.save(draft), true);
		const reloaded = new BuildSession(storage);
		await reloaded.ready;
		assert.deepEqual(reloaded.state, draft);
		assert.equal(session.dirty, false);
	}
});

test('successful saves survive a new session', async () => {
	const storage = memoryBuildStorage();
	const session = new BuildSession(storage);
	await session.ready;
	const state = pickCpu(session.state);
	assert.equal(await session.save(state), true);
	assert.equal(session.dirty, false);
	assert.equal(session.message, '');
	const reloaded = new BuildSession(storage);
	await reloaded.ready;
	assert.deepEqual(reloaded.state, state);
});

test('a failed save keeps the draft across refreshes until saving recovers', async () => {
	const storage = memoryBuildStorage();
	let full = true;
	const session = new BuildSession({
		read: () => storage.read(),
		compareAndSet: (...args) => { if (full) throw new Error('Quota exceeded'); return storage.compareAndSet(...args); },
	});
	await session.ready;
	const draft = pickCpu(session.state);
	assert.equal(await session.save(draft), false);
	await session.refresh();
	assert.deepEqual(session.state, draft);
	assert.equal(session.dirty, true);
	assert.match(session.message, /could not be saved.*Share/);
	full = false;
	assert.equal(await session.save(session.state), true);
	assert.equal(session.dirty, false);
	assert.deepEqual(deserialize(storage.raw), draft);
});

test('simultaneous stale saves keep the winner and preserve the rejected draft', async () => {
	const storage = memoryBuildStorage();
	const first = new BuildSession(storage);
	const second = new BuildSession(storage);
	await Promise.all([first.ready, second.ready]);
	const cpu = pickCpu(first.state);
	const memory = pickMemory(second.state);
	assert.deepEqual(await Promise.all([first.save(cpu), second.save(memory)]), [true, false]);
	assert.deepEqual(deserialize(storage.raw), cpu);
	await second.refresh();
	assert.deepEqual(second.state, memory);
	assert.equal(second.dirty, true);
	assert.match(second.message, /another tab.*unsaved/);
});

test('a clean tab refreshes before accepting more edits', async () => {
	const storage = memoryBuildStorage();
	const first = new BuildSession(storage);
	const second = new BuildSession(storage);
	await Promise.all([first.ready, second.ready]);
	await first.save(pickCpu(first.state));
	await second.refresh();
	await second.save(pickMemory(second.state));
	const saved = activeBuild(deserialize(storage.raw));
	assert.ok(saved.parts.processors);
	assert.ok(saved.parts.memory);
});

test('rapid saves from one tab keep the latest edit', async () => {
	const storage = memoryBuildStorage();
	const session = new BuildSession(storage);
	await session.ready;
	const cpu = pickCpu(session.state);
	const both = pickMemory(cpu);
	assert.deepEqual(await Promise.all([session.save(cpu), session.save(both)]), [true, true]);
	assert.equal(storage.raw, serialize(both));
	assert.deepEqual(session.state, both);
	assert.equal(session.dirty, false);
});

test('unreadable storage cannot be overwritten with an empty fallback', async () => {
	const storage = memoryBuildStorage();
	let writes = 0;
	const session = new BuildSession({
		read: async () => { throw new Error('Storage denied'); },
		compareAndSet: (...args) => { writes++; return storage.compareAndSet(...args); },
	});
	await session.ready;
	assert.match(session.message, /could not be read/);
	assert.equal(await session.save(pickCpu(session.state)), false);
	assert.equal(storage.raw, null);
	assert.equal(writes, 0);
	assert.equal(session.dirty, true);
});

test('a delayed refresh cannot replace an edit made while reading', async () => {
	const storage = memoryBuildStorage();
	const session = new BuildSession(storage);
	await session.ready;
	let finish;
	storage.read = () => new Promise((resolve) => { finish = resolve; });
	const refresh = session.refresh();
	const draft = pickCpu(session.state);
	await session.save(draft);
	finish(null);
	await refresh;
	assert.equal(session.state, draft);
	assert.equal(session.dirty, false);
});

test('out-of-order refresh completion retains the newest read', async () => {
	const storage = memoryBuildStorage();
	const session = new BuildSession(storage);
	await session.ready;
	const reads = [];
	storage.read = () => new Promise((resolve) => reads.push(resolve));
	const old = session.refresh();
	const recent = session.refresh();
	const current = pickCpu(session.state);
	reads[1](serialize(current));
	await recent;
	reads[0](null);
	await old;
	assert.deepEqual(session.state, current);
});
