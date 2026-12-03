import { indexedBuildStorage } from '../../src/lib/build-storage.ts';
import { BuildSession } from '../../src/lib/build-session.ts';
import { productSlug } from '../../src/data/products.ts';
import { addBuild, choosePart, deserialize, initialState, renameBuild, serialize, setQuantity, slotParts, slots } from '../../src/lib/custom-build.ts';

const check = (condition, message) => { if (!condition) throw new Error(message); };
const removeDatabase = (name) => new Promise((resolve, reject) => {
	const request = indexedDB.deleteDatabase(name);
	request.onsuccess = resolve;
	request.onerror = () => reject(request.error);
});

export async function run() {
	const database = `comp3500-test-${crypto.randomUUID()}`;
	const emptyDatabase = `${database}-empty`;
	const factory = () => ({ open: (_name, version) => indexedDB.open(database, version) });
	let imported = renameBuild(initialState(), 'Imported 🎮');
	for (const [index, slot] of slots.entries()) {
		imported = setQuantity(choosePart(imported, slot.id, productSlug(slotParts(slot.id).at(-1))), slot.id, index + 1);
	}
	imported = setQuantity(choosePart(addBuild(imported), 'memory', 'flare-x5-32-gb'), 'memory', 9);
	let legacy = serialize(imported);
	const original = legacy;
	const store = indexedBuildStorage(() => ({ getItem: () => legacy, setItem: (_key, raw) => { legacy = raw; } }), factory);
	try {
		let rejected = false;
		try { await indexedBuildStorage(() => { throw new Error('Legacy storage denied'); }, factory).read(); }
		catch { rejected = true; }
		check(rejected, 'unreadable migration source was accepted');
		check(await store.read() === original, 'legacy import changed the saved build');
		legacy = serialize(renameBuild(deserialize(original), 'Legacy tab newer edit'));
		check(await store.read() === original, 'cached localStorage replaced the imported record');
		check(await indexedBuildStorage(() => ({ getItem: () => legacy }), factory).read() === original, 'reopening storage reimported a legacy edit');

		const emptyFactory = () => ({ open: (_name, version) => indexedDB.open(emptyDatabase, version) });
		let emptyLegacy = null;
		const emptyStore = indexedBuildStorage(() => ({ getItem: () => emptyLegacy }), emptyFactory);
		check(await emptyStore.read() === null, 'empty legacy source produced a saved build');
		emptyLegacy = original;
		check(await emptyStore.read() === null, 'empty migration reimported a later legacy build');

		const first = new BuildSession(store);
		const stale = new BuildSession(store);
		await Promise.all([first.ready, stale.ready]);
		const winner = renameBuild(first.state, 'Winner');
		const draft = renameBuild(stale.state, 'Unsaved draft');
		check(await first.save(winner), 'first save failed');
		check(legacy === serialize(winner), 'accepted save was not mirrored');
		check(!await stale.save(draft), 'stale snapshot overwrote the winner');
		check(legacy === serialize(winner), 'rejected draft was mirrored');
		await stale.refresh();
		check(stale.dirty && stale.state === draft, 'rejected save lost the draft');
		check(await store.read() === serialize(winner), 'winner was changed');

		const noMirror = indexedBuildStorage(() => ({ getItem: () => null, setItem: () => { throw new Error('Storage denied'); } }), factory);
		check(await noMirror.compareAndSet(serialize(winner), serialize(draft)), 'mirror failure changed commit result');
		check(await store.read() === serialize(draft), 'mirror failure rolled back committed data');

		const claims = await Promise.all(['a', 'b'].map((account) => store.claim(account)));
		check(claims[0] !== claims[1], 'two accounts both claimed, or both lost, this browser copy');
		const [winnerAccount, loserAccount] = claims[0] ? ['a', 'b'] : ['b', 'a'];
		const reopened = indexedBuildStorage(() => ({ getItem: () => legacy }), factory);
		check(await reopened.claim(winnerAccount) && !await reopened.claim(loserAccount), 'the owner of this browser copy did not persist');
		check(await reopened.read() === serialize(draft), 'claiming changed the saved build');

		const abortFactory = () => ({ open: (_name, version) => {
			const open = indexedDB.open(database, version);
			open.addEventListener('success', () => {
				const db = open.result;
				const start = db.transaction.bind(db);
				db.transaction = (...args) => {
					const tx = start(...args);
					const store = tx.objectStore('builds');
					const put = store.put.bind(store);
					store.put = (...values) => { const request = put(...values); request.onsuccess = () => tx.abort(); return request; };
					tx.objectStore = () => store;
					return tx;
				};
			});
			return open;
		} });
		const failed = new BuildSession(indexedBuildStorage(() => ({ getItem: () => legacy }), abortFactory));
		await failed.ready;
		const failedDraft = renameBuild(failed.state, 'Aborted transaction');
		check(!await failed.save(failedDraft), 'aborted transaction reported success');
		check(failed.dirty && failed.state === failedDraft, 'aborted transaction lost its draft');
		check(await store.read() === serialize(draft), 'aborted transaction changed saved data');

		for (let batch = 0; batch < 100; batch++) {
			const sessions = Array.from({ length: 3 }, () => new BuildSession(store));
			await Promise.all(sessions.map((session) => session.ready));
			const drafts = sessions.map((session, tab) => renameBuild(session.state, `batch${batch}-tab${tab}`));
			const saved = [false, false, false];
			const order = [batch % 3, (batch + 1) % 3, (batch + 2) % 3];
			await Promise.all(order.map(async (tab) => { saved[tab] = await sessions[tab].save(drafts[tab]); }));
			check(saved.filter(Boolean).length === 1, `batch ${batch}: expected exactly one winner`);
			check(await store.read() === serialize(drafts[saved.indexOf(true)]), `batch ${batch}: winner not durable`);
			for (let tab = 0; tab < sessions.length; tab++) {
				check(sessions[tab].state === drafts[tab] && sessions[tab].dirty === !saved[tab], `batch ${batch}: draft ${tab} lost`);
			}
		}
		return { passed: true, concurrentBatches: 100, writersPerBatch: 3, migration: true, emptyMigration: true, staleSaveRejected: true, rejectedMirror: true, mirrorFailure: true, transactionAbort: true, ownerClaim: true };
	} finally {
		await Promise.all([removeDatabase(database), removeDatabase(emptyDatabase)]);
	}
}
