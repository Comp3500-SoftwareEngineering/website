// Bounded exhaustive check of BuildSession (src/lib/build-session.ts) across two browser tabs.
// Runs the real class against every order of tab actions up to DEPTH steps. See .claude/skills/verify-build-session/SKILL.md.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BuildSession } from '../src/lib/build-session.ts';
import { renameBuild, STORAGE_KEY } from '../src/lib/custom-build.ts';

const DEPTH = Number(process.env.INTERLEAVING_DEPTH ?? 7);
const TABS = [0, 1];
// Web Locks granted one holder at a time, as in the browser. `undefined` is the plain-HTTP fallback.
const serialLocks = () => {
	let queue = Promise.resolve();
	return { request: (_name, work) => (queue = queue.then(work, work)) };
};

// One world: a shared store plus, per tab, the copy of it that tab reads (`view`) and a BuildSession.
// shared: every tab reads the store directly (what the Web Storage spec promises).
// cached: a tab's reads lag until the browser delivers the change with a `storage` event (how multi-process browsers implement it).
function world(mode, locks) {
	const store = { raw: null, writer: 'none' };
	const tabs = TABS.map((id) => {
		const tab = { id, view: { raw: null, writer: 'none' }, edits: 0, drafts: [] };
		const read = () => (mode === 'shared' ? store : tab.view);
		const storage = {
			getItem: (key) => (key === STORAGE_KEY ? read().raw : null),
			setItem: (key, raw) => {
				const replaced = { ...store };
				// The only overwrite allowed: of a value this tab has already read back (its session's `saved`).
				if (replaced.raw !== tab.lastRead) world.lost.push({ tab: id, overwrote: replaced.writer });
				store.raw = raw;
				store.writer = `tab ${id} edit ${tab.edits}`;
				tab.view = { ...store };
				tab.lastRead = raw;
			},
		};
		tab.session = new BuildSession(() => storage, locks?.());
		tab.lastRead = read().raw;
		tab.state = tab.session.state;
		return tab;
	});
	const world = { store, tabs, lost: [], mode };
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
		tab.session.refresh();
		if (!tab.session.dirty) tab.lastRead = tab.view.raw;
		tab.state = tab.session.state;
	} })),
];

async function explore(mode, locks) {
	const counterexamples = [];
	let runs = 0;
	const replay = async (path) => {
		const w = world(mode, locks);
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

for (const [label, locks] of [['with Web Locks', serialLocks], ['without Web Locks', undefined]]) {
	test(`no tab overwrites saved builds it has not read (shared storage, ${label})`, async () => {
		const { runs, counterexamples } = await explore('shared', locks);
		assert.ok(runs > 100);
		assert.equal(counterexamples.length && describe(shortest(counterexamples)), 0);
	});
}

// Known finding: with per-tab cached storage the stale-read window lets a save pass its check and overwrite another tab's build.
// This test documents the shortest such order. If it starts failing because none is found, the design changed: update the skill.
test('cached storage: the stale-read lost update is still reachable (known finding)', async () => {
	const { counterexamples } = await explore('cached', serialLocks);
	assert.ok(counterexamples.length > 0);
	assert.equal(describe(shortest(counterexamples)), 'tab 0 edits and saves → tab 1 edits and saves ⇒ tab 1 overwrote tab 0 edit 1, which it never read');
});
