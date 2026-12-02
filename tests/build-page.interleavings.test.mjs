import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BuildSession } from '../src/lib/build-session.ts';
import { addBuild, choosePart, deleteBuild, initialState, renameBuild, serialize, switchBuild } from '../src/lib/custom-build.ts';
import { memoryBuildStorage } from './helpers/build-storage.mjs';

// Preserve the original reproduction by executing the page's actual refresh callback.
const source = readFileSync(new URL('../src/pages/build.astro', import.meta.url), 'utf8');
const match = source.match(/const refresh = async \(\) => \{([\s\S]*?)\n\t\t\};/);
assert.ok(match, 'Actual page refresh handler must be found');

function page(session) {
	const editor = { value: 'Unfinished name', focused: true };
	let editing = false;
	let renders = 0;
	const handler = new Function('field', 'session', 'root', 'render', `
		let state;
		let confirming = false;
		let refreshPending = false;
		const showSaveStatus = () => {};
		return {
			refresh: async () => { ${match[1]} },
			get pending() { return refreshPending; },
			get state() { return state; },
			set confirming(value) { confirming = value; },
		};
	`)(() => editing ? editor : null, session, { isConnected: true }, () => {
		renders++;
		if (editing) { editor.value = ''; editor.focused = false; }
	});
	return { handler, editor, edit: (value) => { editing = value; }, renders: () => renders };
}

test('a refresh started before rename cannot discard unfinished input or focus', async () => {
	let release;
	const session = { state: {}, refresh: async (canApply = () => true) => {
		await new Promise((resolve) => { release = resolve; });
		return canApply();
	} };
	const ui = page(session);
	const pending = ui.handler.refresh();
	ui.edit(true);
	release();
	await pending;
	assert.equal(ui.renders(), 0, 'A refresh started before rename must not rebuild the tabs after rename begins');
	assert.equal(ui.editor.value, 'Unfinished name');
	assert.equal(ui.editor.focused, true);
});

test('rename opened during a read preserves the session baseline and refuses a stale commit', async () => {
	const storage = memoryBuildStorage();
	const session = new BuildSession(storage);
	await session.ready;
	const original = session.state;
	const remote = renameBuild(original, 'Other tab');
	storage.raw = serialize(remote);
	let release;
	storage.read = () => new Promise((resolve) => { release = resolve; });
	const ui = page(session);
	const pending = ui.handler.refresh();
	ui.edit(true);
	release(storage.raw);
	await pending;
	assert.equal(session.state, original);
	assert.equal(ui.handler.pending, true);
	ui.edit(false);
	const draft = renameBuild(original, 'My draft');
	assert.equal(await session.save(draft), false);
	assert.equal(storage.raw, serialize(remote));
	assert.equal(session.state, draft);
	assert.equal(session.dirty, true);
});

for (const editing of ['rename', 'delete confirmation']) {
	test(`deferred refresh applies after cancelling ${editing}`, async () => {
		const storage = memoryBuildStorage();
		const session = new BuildSession(storage);
		await session.ready;
		const ui = page(session);
		if (editing === 'rename') ui.edit(true);
		else ui.handler.confirming = true;
		const remote = renameBuild(session.state, 'Updated elsewhere');
		storage.raw = serialize(remote);
		await ui.handler.refresh();
		assert.equal(ui.renders(), 0);
		assert.equal(ui.handler.pending, true);
		ui.edit(false);
		ui.handler.confirming = false;
		await ui.handler.refresh();
		assert.deepEqual(ui.handler.state, remote);
		assert.equal(ui.handler.pending, false);
		assert.equal(ui.renders(), 1);
	});
}

test('save, rename, delete and switch invalidate in-flight reads and survive reload', async () => {
	const base = choosePart(addBuild(choosePart(initialState(), 'processors', 'ryzen-5-7600')), 'memory', 'flare-x5-32-gb');
	for (const operation of [
		(state) => choosePart(state, 'graphics', 'geforce-rtx-4060-ti'),
		(state) => renameBuild(state, 'Local rename'),
		deleteBuild,
		(state) => switchBuild(state, '1'),
	]) {
		const storage = memoryBuildStorage();
		storage.raw = serialize(base);
		const session = new BuildSession(storage);
		await session.ready;
		const ui = page(session);
		let release;
		storage.read = () => new Promise((resolve) => { release = resolve; });
		const pending = ui.handler.refresh();
		const draft = operation(session.state);
		assert.equal(await session.save(draft), true);
		release(serialize(base));
		await pending;
		assert.equal(ui.renders(), 0);
		assert.equal(session.state, draft);
		storage.read = async () => storage.raw;
		await ui.handler.refresh();
		assert.deepEqual(ui.handler.state, draft);
		assert.equal(ui.handler.pending, false);
		const reloaded = new BuildSession(storage);
		await reloaded.ready;
		assert.deepEqual(reloaded.state, draft);
	}
});

test('reload requests are guarded while a rename is unfinished', () => {
	const callback = source.match(/window.addEventListener\('beforeunload', \(event\) => \{([\s\S]*?)\n\t\}\);/);
	assert.ok(callback);
	let prevented = false;
	new Function('current', 'document', 'event', callback[1])(
		{ session: { dirty: false } }, { querySelector: () => ({ value: 'Unfinished' }) }, { preventDefault: () => { prevented = true; } },
	);
	assert.equal(prevented, true);
});

test('completed saves drain deferred notifications; refused drafts are not refreshed away', async () => {
	const callback = source.match(/const write = async \(value: BuildState\) => \{([\s\S]*?)\n\t\t\};/);
	assert.ok(callback);
	for (const saved of [true, false]) {
		let refreshed = 0;
		const write = new Function('session', 'changes', 'showSaveStatus', 'refresh', `
			let refreshPending = true;
			return async (value) => { ${callback[1]} };
		`)(
			{ save: async () => saved }, { postMessage: () => {} }, () => {}, async () => { refreshed++; },
		);
		assert.equal(await write({}), saved);
		assert.equal(refreshed, saved ? 1 : 0);
	}
});
