import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BuildSession } from '../src/lib/build-session.ts';
import { activeBuild, choosePart, deserialize, serialize } from '../src/lib/custom-build.ts';

// Bun has no Web Locks; the bundled Node run also checks the native lock manager.
const locks = globalThis.navigator?.locks ?? { request: async (_name, work) => work() };
const memoryStorage = () => {
	let raw = null;
	return { getItem: () => raw, setItem: (_key, value) => { raw = value; } };
};
const pickCpu = (state) => choosePart(state, 'processors', 'ryzen-5-7600');
const pickMemory = (state) => choosePart(state, 'memory', 'flare-x5-32-gb');

test('successful saves survive a new session', async () => {
	const storage = memoryStorage();
	const session = new BuildSession(() => storage, locks);
	const state = pickCpu(session.state);
	assert.equal(await session.save(state), true);
	assert.equal(session.dirty, false);
	assert.equal(session.message, '');
	assert.deepEqual(new BuildSession(() => storage, locks).state, state);
});

test('a failed save keeps the draft across refreshes until saving recovers', async () => {
	const storage = memoryStorage();
	let full = true;
	const session = new BuildSession(() => ({
		getItem: storage.getItem,
		setItem: (...args) => { if (full) throw new Error('Quota exceeded'); storage.setItem(...args); },
	}), locks);
	const draft = pickCpu(session.state);
	assert.equal(await session.save(draft), false);
	session.refresh();
	assert.deepEqual(session.state, draft);
	assert.equal(session.dirty, true);
	assert.match(session.message, /could not be saved.*Share/);
	full = false;
	assert.equal(await session.save(session.state), true);
	assert.equal(session.dirty, false);
	assert.deepEqual(deserialize(storage.getItem()), draft);
});

test('simultaneous stale saves keep the winner and preserve the rejected draft', async () => {
	const storage = memoryStorage();
	const first = new BuildSession(() => storage, locks);
	const second = new BuildSession(() => storage, locks);
	const cpu = pickCpu(first.state);
	const memory = pickMemory(second.state);
	assert.deepEqual(await Promise.all([first.save(cpu), second.save(memory)]), [true, false]);
	assert.deepEqual(deserialize(storage.getItem()), cpu);
	second.refresh();
	assert.deepEqual(second.state, memory);
	assert.equal(second.dirty, true);
	assert.match(second.message, /another tab.*unsaved/);
});

test('a clean tab refreshes before accepting more edits', async () => {
	const storage = memoryStorage();
	const first = new BuildSession(() => storage, locks);
	const second = new BuildSession(() => storage, locks);
	await first.save(pickCpu(first.state));
	second.refresh();
	await second.save(pickMemory(second.state));
	const saved = activeBuild(deserialize(storage.getItem()));
	assert.ok(saved.parts.processors);
	assert.ok(saved.parts.memory);
});

test('rapid saves from one tab keep the latest edit', async () => {
	const storage = memoryStorage();
	const session = new BuildSession(() => storage, locks);
	const cpu = pickCpu(session.state);
	const both = pickMemory(cpu);
	assert.deepEqual(await Promise.all([session.save(cpu), session.save(both)]), [true, true]);
	assert.equal(storage.getItem(), serialize(both));
	assert.deepEqual(session.state, both);
	assert.equal(session.dirty, false);
});

test('unreadable storage cannot be overwritten with an empty fallback', async () => {
	const storage = memoryStorage();
	let blocked = true;
	const session = new BuildSession(() => {
		if (blocked) throw new Error('Storage denied');
		return storage;
	}, locks);
	assert.match(session.message, /could not be read/);
	blocked = false;
	assert.equal(await session.save(pickCpu(session.state)), false);
	assert.equal(storage.getItem(), null);
	assert.equal(session.dirty, true);
});

test('without Web Locks saves still work and still reject stale writes', async () => {
	const storage = memoryStorage();
	const session = new BuildSession(() => storage, undefined);
	const draft = pickCpu(session.state);
	assert.equal(await session.save(draft), true);
	assert.deepEqual(deserialize(storage.getItem()), draft);
	storage.setItem('', serialize(pickMemory(draft)));
	assert.equal(await session.save(draft), false);
	assert.match(session.message, /another tab/);
});
