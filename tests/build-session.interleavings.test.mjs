// Bounded exhaustive check of BuildSession (src/lib/build-session.ts) across two browser tabs.
// Runs the real class against every order of tab actions up to DEPTH steps. See .claude/skills/verify-build-session/SKILL.md.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BuildSession } from '../src/lib/build-session.ts';
import { renameBuild } from '../src/lib/custom-build.ts';

const DEPTH = Number(process.env.INTERLEAVING_DEPTH ?? 7);
const TABS = [0, 1];

// One world: a shared store plus, per tab, the copy of it that tab reads (`view`) and a BuildSession.
// shared: every tab reads the store directly (what the Web Storage spec promises).
// cached: a tab's reads lag until the browser delivers the change with a `storage` event (how multi-process browsers implement it).
async function world(mode, atomic = true) {
	const store = { raw: null, writer: 'none' };
	const tabs = TABS.map((id) => {
		const tab = { id, view: { raw: null, writer: 'none' }, edits: 0, drafts: [] };
		const read = () => (mode === 'shared' ? store : tab.view);
		const storage = {
			read: async () => read().raw,
			compareAndSet: async (expected, raw) => {
				// The legacy control compares a cached read; production compares inside the write transaction.
				if ((atomic ? store.raw : read().raw) !== expected) return false;
				const replaced = { ...store };
				// The only overwrite allowed: of a value this tab has already read back (its session's `saved`).
				if (replaced.raw !== tab.lastRead) world.lost.push({ tab: id, overwrote: replaced.writer });
				store.raw = raw;
				store.writer = `tab ${id} edit ${tab.edits}`;
				tab.view = { ...store };
				tab.lastRead = raw;
				return true;
			},
		};
		tab.session = new BuildSession(storage);
		tab.lastRead = read().raw;
		tab.state = tab.session.state;
		return tab;
	});
	const world = { store, tabs, lost: [], mode };
	await Promise.all(tabs.map((tab) => tab.session.ready));
	return world;
}

const actions = (w) => [
	...w.tabs.map((tab) => ({ name: `tab ${tab.id} edits and saves`, run: async () => {
		tab.edits += 1;
		const draft = renameBuild(tab.state, `t${tab.id}e${tab.edits}`);
		tab.state = draft;
		const saved = await tab.session.save(draft);
		// A refused or failed save must keep the edit as an unsaved draft.
		if (!saved) assert.ok(tab.session.dirty && tab.session.state === draft, `tab ${tab.id} dropped its unsaved edit`);
	} })),
	...w.tabs.filter((tab) => tab.view.raw !== w.store.raw).map((tab) => ({ name: `tab ${tab.id} receives the storage event`, run: async () => {
		tab.view = { ...w.store };
		// build.astro's onStorage handler: refresh, then adopt the session's state.
		await tab.session.refresh();
		if (!tab.session.dirty) tab.lastRead = tab.view.raw;
		tab.state = tab.session.state;
	} })),
];

async function explore(mode, atomic = true) {
	const counterexamples = [];
	let runs = 0;
	const replay = async (path) => {
		const w = await world(mode, atomic);
		const steps = [];
		for (const index of path) {
			const action = actions(w)[index];
			steps.push(action.name);
			await action.run();
		}
		return { w, steps };
	};
	const walk = async (path) => {
		const { w, steps } = await replay(path);
		runs += 1;
		if (w.lost.length) return counterexamples.push({ steps, lost: w.lost[0] });
		if (path.length === DEPTH) return;
		for (let index = 0; index < actions(w).length; index += 1) await walk([...path, index]);
	};
	await walk([]);
	return { runs, counterexamples };
}

const shortest = (list) => list.reduce((a, b) => (b.steps.length < a.steps.length ? b : a));
const describe = ({ steps, lost }) => `${steps.join(' → ')} ⇒ tab ${lost.tab} overwrote ${lost.overwrote}, which it never read`;

for (const mode of ['shared', 'cached']) {
	test(`no tab overwrites saved builds it has not read (${mode} snapshots, atomic writes)`, async () => {
		const { runs, counterexamples } = await explore(mode);
		console.log(`${mode}: ${runs} schedules through depth ${DEPTH}`);
		assert.ok(runs > 100);
		assert.equal(counterexamples.length && describe(shortest(counterexamples)), 0);
	});
}

test('legacy cached comparison reproduces the original two-save counterexample', async () => {
	const { counterexamples } = await explore('cached', false);
	assert.ok(counterexamples.length > 0);
	assert.equal(describe(shortest(counterexamples)), 'tab 0 edits and saves → tab 1 edits and saves ⇒ tab 1 overwrote tab 0 edit 1, which it never read');
});
