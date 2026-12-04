import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BuildSession } from '../src/lib/build-session.ts';
import { MfaRequiredError, serverBuildStorage, UnauthorizedError } from '../src/lib/build-server-storage.ts';
import { signedInOrLocal, syncedBuildStorage } from '../src/lib/build-synced-storage.ts';
import { choosePart, serialize } from '../src/lib/custom-build.ts';
import { memoryBuildStorage } from './helpers/build-storage.mjs';

const jwt = (sub, session = 1) => `x.${btoa(JSON.stringify({ sub, session }))}.x`;

function fakeApi({ users = { [jwt('a')]: 'a', [jwt('b')]: 'b' } } = {}) {
	const docs = new Map();
	const calls = [];
	const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
	const fetch = async (url, init) => {
		calls.push({ url, method: init.method, headers: init.headers, body: init.body });
		const user = users[(init.headers.Authorization ?? '').replace('Bearer ', '')];
		if (!user) return json(401, { error: 'unauthorized' });
		const doc = docs.get(user) ?? { version: 0, state: null };
		if (init.method === 'GET') return json(200, doc);
		if (init.headers['If-Match'] !== `"${doc.version}"`) return json(412, { error: 'version_conflict', version: doc.version });
		docs.set(user, { version: doc.version + 1, state: JSON.parse(init.body).state });
		return json(200, { version: doc.version + 1 });
	};
	return { fetch, docs, calls };
}

const client = (api, token = jwt('a')) => serverBuildStorage({ baseUrl: 'http://api.test', getToken: async () => token, fetch: api.fetch });
const state = (name = 'Build 1') => serialize({ activeId: '1', builds: [{ id: '1', name, parts: {} }] });
const withCpu = () => serialize(choosePart(JSON.parse(state()), 'processors', 'ryzen-5-7600'));

test('an account with nothing saved reads null, saves, and reads its own state back', async () => {
	const api = fakeApi();
	const storage = client(api);
	assert.equal(await storage.read(), null);
	assert.equal(await storage.compareAndSet(null, state()), true);
	assert.deepEqual(JSON.parse(await storage.read()), JSON.parse(state()));
});

test('a cleared account does not reimport its browser copy and can save a new build', async () => {
	const api = fakeApi();
	const local = memoryBuildStorage();
	local.raw = state('Old browser copy');
	await local.claim('a');
	api.docs.set('a', { version: 2, state: null });

	const storage = syncedBuildStorage(local, client(api));
	assert.equal(await storage.read(), null);
	assert.deepEqual(api.calls.map(call => call.method), ['GET']);
	assert.equal(await storage.compareAndSet(null, state('New build')), true);
	assert.equal(api.calls.at(-1).headers['If-Match'], '"2"');
	assert.deepEqual(api.docs.get('a').state, JSON.parse(state('New build')));
});

test('a save needs a prior read and the current baseline, and makes no request otherwise', async () => {
	const api = fakeApi();
	const storage = client(api);
	assert.equal(await storage.compareAndSet(null, state()), false);
	await storage.read();
	assert.equal(await storage.compareAndSet(state('not what was read'), state()), false);
	assert.equal(api.calls.filter((call) => call.method === 'PUT').length, 0);
});

test('of two clients holding the same version only one save lands, and the loser can recover', async () => {
	const api = fakeApi();
	const a = client(api);
	const b = client(api);
	await a.read();
	await b.read();
	assert.equal(await a.compareAndSet(null, state('A')), true);
	assert.equal(await b.compareAndSet(null, state('B')), false);
	assert.equal(await b.compareAndSet(null, state('B again')), false);
	const seen = await b.read();
	assert.equal(JSON.parse(seen).builds[0].name, 'A');
	assert.equal(await b.compareAndSet(seen, state('B after refresh')), true);
	assert.equal(JSON.parse(await a.read()).builds[0].name, 'B after refresh');
});

test('every request carries the bearer token and the version in If-Match', async () => {
	const api = fakeApi();
	const storage = client(api);
	await storage.read();
	await storage.compareAndSet(null, state());
	await storage.read();
	await storage.compareAndSet(JSON.stringify(JSON.parse(state())), withCpu());
	const puts = api.calls.filter((call) => call.method === 'PUT');
	assert.deepEqual(puts.map((call) => call.headers['If-Match']), ['"0"', '"1"']);
	assert.ok(api.calls.every((call) => call.headers.Authorization === `Bearer ${jwt('a')}`));
	assert.ok(api.calls.every((call) => call.url === 'http://api.test/v1/state'));
});

test('users never see each other\'s saved builds', async () => {
	const api = fakeApi();
	const a = client(api);
	const b = client(api, jwt('b'));
	await a.read();
	await a.compareAndSet(null, state('A only'));
	assert.equal(await b.read(), null);
});

test('a missing or rejected token throws UnauthorizedError instead of reporting a conflict', async () => {
	const api = fakeApi();
	const none = serverBuildStorage({ baseUrl: 'http://api.test', getToken: async () => null, fetch: api.fetch });
	await assert.rejects(() => none.read(), UnauthorizedError);
	assert.equal(api.calls.length, 0);
	await assert.rejects(() => client(api, 'expired').read(), UnauthorizedError);
});

test('server errors throw so the session keeps the draft and says it could not save', async () => {
	const failing = { fetch: async () => new Response('{}', { status: 500 }) };
	await assert.rejects(() => client(failing).read());
	const api = fakeApi();
	const storage = client(api);
	await storage.read();
	const original = api.fetch;
	api.fetch = async (url, init) => (init.method === 'PUT' ? new Response('{}', { status: 422 }) : original(url, init));
	const flaky = serverBuildStorage({ baseUrl: 'http://api.test', getToken: async () => jwt('a'), fetch: (u, i) => api.fetch(u, i) });
	await flaky.read();
	await assert.rejects(() => flaky.compareAndSet(null, state()));
});

test('BuildSession over the server: a stale tab keeps its draft and the other tab\'s save stands', async () => {
	const api = fakeApi();
	const tabA = new BuildSession(client(api));
	const tabB = new BuildSession(client(api));
	await Promise.all([tabA.ready, tabB.ready]);
	assert.equal(await tabA.save(choosePart(tabA.state, 'processors', 'ryzen-5-7600')), true);
	const draft = choosePart(tabB.state, 'memory', 'flare-x5-32-gb');
	assert.equal(await tabB.save(draft), false);
	assert.equal(tabB.dirty, true);
	assert.equal(tabB.state, draft);
	assert.match(tabB.message, /changed in another tab/);
	const reader = new BuildSession(client(api));
	await reader.ready;
	assert.equal(reader.state.builds[0].parts.processors.slug, 'ryzen-5-7600');
	assert.equal(reader.state.builds[0].parts.memory, undefined);
});

test('first sign-in imports the saved builds from this browser once', async () => {
	const api = fakeApi();
	const local = memoryBuildStorage();
	local.raw = withCpu();
	const synced = syncedBuildStorage(local, client(api));
	assert.equal(await synced.read(), withCpu());
	assert.deepEqual(api.docs.get('a').state, JSON.parse(withCpu()));
	assert.equal(api.docs.get('a').version, 1);
	assert.equal(await synced.read(), JSON.stringify(JSON.parse(withCpu())));
	assert.equal(api.docs.get('a').version, 1);
});

test('two tabs racing the first import produce one server copy and both end up with it', async () => {
	const api = fakeApi();
	const localA = memoryBuildStorage();
	const localB = memoryBuildStorage();
	localA.raw = withCpu();
	localB.raw = withCpu();
	const [a, b] = await Promise.all([syncedBuildStorage(localA, client(api)).read(), syncedBuildStorage(localB, client(api)).read()]);
	assert.equal(api.docs.get('a').version, 1);
	assert.deepEqual(JSON.parse(a), JSON.parse(b));
});

test('with nothing local and nothing on the server the first read is null and nothing is uploaded', async () => {
	const api = fakeApi();
	const synced = syncedBuildStorage(memoryBuildStorage(), client(api));
	assert.equal(await synced.read(), null);
	assert.equal(api.calls.filter((call) => call.method === 'PUT').length, 0);
});

test('an account that already has builds wins over this browser\'s older copy and is mirrored locally', async () => {
	const api = fakeApi();
	const owner = client(api);
	await owner.read();
	await owner.compareAndSet(null, state('From another device'));
	const local = memoryBuildStorage();
	local.raw = withCpu();
	const synced = syncedBuildStorage(local, client(api));
	const raw = await synced.read();
	assert.equal(JSON.parse(raw).builds[0].name, 'From another device');
	assert.equal(local.raw, raw);
});

test('saves go to the server, are mirrored locally, and a failing server save does not touch the mirror', async () => {
	const api = fakeApi();
	const local = memoryBuildStorage();
	const synced = syncedBuildStorage(local, client(api));
	const session = new BuildSession(synced);
	await session.ready;
	assert.equal(await session.save(choosePart(session.state, 'processors', 'ryzen-5-7600')), true);
	assert.equal(JSON.parse(local.raw).builds[0].parts.processors.slug, 'ryzen-5-7600');
	assert.equal(api.docs.get('a').state.builds[0].parts.processors.slug, 'ryzen-5-7600');

	const before = local.raw;
	api.fetch = async () => new Response('{}', { status: 500 });
	const broken = new BuildSession(syncedBuildStorage(local, serverBuildStorage({ baseUrl: 'http://api.test', getToken: async () => jwt('a'), fetch: (u, i) => api.fetch(u, i) })));
	await broken.ready;
	assert.equal(await broken.save(choosePart(broken.state, 'memory', 'flare-x5-32-gb')), false);
	assert.equal(local.raw, before);
	assert.equal(broken.dirty, true);
});

test('a broken local mirror never fails a save that reached the server', async () => {
	const api = fakeApi();
	const local = { async read() { throw new Error('IndexedDB unavailable'); }, async compareAndSet() { throw new Error('IndexedDB unavailable'); } };
	const synced = syncedBuildStorage(local, client(api));
	await synced.read().catch(() => {});
	const server = client(api);
	const direct = syncedBuildStorage(local, server);
	await server.read();
	assert.equal(await direct.compareAndSet(null, state('saved anyway')), true);
	assert.equal(api.docs.get('a').state.builds[0].name, 'saved anyway');
});

test('signed-in users use the synced storage and everyone else keeps using this browser', async () => {
	const api = fakeApi();
	const local = memoryBuildStorage();
	local.raw = state('Only here');
	const synced = syncedBuildStorage(local, client(api));
	let signedIn = false;
	const storage = signedInOrLocal(local, synced, async () => signedIn);
	assert.equal(await storage.read(), state('Only here'));
	assert.equal(await storage.compareAndSet(state('Only here'), state('Edited offline')), true);
	assert.equal(local.raw, state('Edited offline'));
	assert.equal(api.calls.length, 0);
	signedIn = true;
	assert.equal(JSON.parse(await storage.read()).builds[0].name, 'Edited offline');
	assert.equal(api.docs.get('a').version, 1);
});

test('a rejected session falls back to this browser instead of showing empty builds', async () => {
	const api = fakeApi({ users: {} });
	const local = memoryBuildStorage();
	local.raw = state('Kept locally');
	const storage = signedInOrLocal(local, syncedBuildStorage(local, client(api, 'expired')), async () => true);
	assert.equal(await storage.read(), state('Kept locally'));
	assert.equal(await storage.compareAndSet(state('Kept locally'), state('Still saved locally')), true);
	assert.equal(local.raw, state('Still saved locally'));
});

test('other server failures are not hidden by the local fallback', async () => {
	const local = memoryBuildStorage();
	const broken = serverBuildStorage({ baseUrl: 'http://api.test', getToken: async () => jwt('a'), fetch: async () => new Response('{}', { status: 500 }) });
	const storage = signedInOrLocal(local, syncedBuildStorage(local, broken), async () => true);
	await assert.rejects(() => storage.read());
});

const refuse = (status, body) => async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('a sign-in that still owes a second factor is told apart from a rejected session', async () => {
	const storage = serverBuildStorage({ baseUrl: 'http://api.test', getToken: async () => jwt('a'), fetch: refuse(403, { error: 'mfa_required' }) });
	await assert.rejects(() => storage.read(), (error) => error instanceof MfaRequiredError && error instanceof UnauthorizedError && /two-factor/i.test(error.message));
});

test('a half signed-in user keeps working on this browser and nothing is sent for saving', async () => {
	const local = memoryBuildStorage();
	local.raw = state('Kept locally');
	const half = serverBuildStorage({ baseUrl: 'http://api.test', getToken: async () => jwt('a'), fetch: refuse(403, { error: 'mfa_required' }) });
	const storage = signedInOrLocal(local, syncedBuildStorage(local, half), async () => true);
	assert.equal(await storage.read(), state('Kept locally'));
	assert.equal(await storage.compareAndSet(state('Kept locally'), state('Edited')), true);
	assert.equal(local.raw, state('Edited'));
});

test('other forbidden answers are real errors, not a sign-in problem', async () => {
	for (const body of [{ error: 'forbidden' }, {}, { error: 'mfa_required_not' }]) {
		const storage = serverBuildStorage({ baseUrl: 'http://api.test', getToken: async () => jwt('a'), fetch: refuse(403, body) });
		await assert.rejects(() => storage.read(), (error) => !(error instanceof UnauthorizedError) && /403/.test(error.message));
	}
});

test('without an API configured the local storage is used and the sign-in check is never made', async () => {
	const local = memoryBuildStorage();
	let asked = false;
	const storage = signedInOrLocal(local, undefined, async () => { asked = true; return true; });
	assert.equal(await storage.read(), null);
	assert.equal(asked, false);
});

function oneBrowser() {
	const api = fakeApi({ users: { [jwt('a')]: 'a', [jwt('a', 2)]: 'a', [jwt('b')]: 'b' } });
	const local = memoryBuildStorage();
	let token = null;
	const open = () => signedInOrLocal(
		local,
		syncedBuildStorage(local, serverBuildStorage({ baseUrl: 'http://api.test', getToken: async () => token, fetch: api.fetch })),
		async () => token !== null,
	);
	const signIn = (user, session) => { token = user && jwt(user, session); };
	const seed = async (user, raw) => {
		const owner = client(api, jwt(user));
		await owner.read();
		await owner.compareAndSet(null, raw);
	};
	return { api, local, open, signIn, seed };
}

const puts = (api) => api.calls.filter((call) => call.method === 'PUT').length;

test('builds mirrored for one account are never imported into another account', async () => {
	const { api, local, open, signIn, seed } = oneBrowser();
	await seed('a', state('A private'));
	signIn('a');
	await open().read();
	signIn(null);
	assert.equal(await open().read(), state('A private'));
	signIn('b');
	const before = puts(api);
	assert.equal(await open().read(), null);
	assert.equal(puts(api), before);
	assert.equal(api.docs.get('b'), undefined);
	assert.equal(local.raw, state('A private'));
});

test('builds an account saved from this browser are not imported into the next account', async () => {
	const { api, open, signIn } = oneBrowser();
	signIn('a');
	const a = open();
	await a.read();
	await a.compareAndSet(null, state('A saved'));
	signIn('b');
	assert.equal(await open().read(), null);
	assert.equal(api.docs.get('b'), undefined);
});

test('guest builds imported into one account are not imported again into another', async () => {
	const { api, local, open, signIn } = oneBrowser();
	local.raw = state('Guest');
	signIn('a');
	await open().read();
	signIn('b');
	assert.equal(await open().read(), null);
	assert.equal(api.docs.get('b'), undefined);
});

test('edits made while signed out after an account stay out of other accounts and survive their saves', async () => {
	const { api, local, open, signIn, seed } = oneBrowser();
	await seed('a', state('A private'));
	signIn('a');
	await open().read();
	signIn(null);
	const guest = open();
	await guest.read();
	assert.equal(await guest.compareAndSet(state('A private'), state('Edited signed out')), true);
	signIn('b');
	const b = new BuildSession(open());
	await b.ready;
	assert.equal(api.docs.get('b'), undefined);
	assert.equal(await b.save(choosePart(b.state, 'processors', 'ryzen-5-7600')), true);
	assert.equal(api.docs.get('b').state.builds[0].name, 'Build 1');
	assert.equal(local.raw, state('Edited signed out'));
});

test('another account with saved builds gets its own and leaves the first account\'s browser copy alone', async () => {
	const { local, open, signIn, seed } = oneBrowser();
	await seed('a', state('A private'));
	await seed('b', state('B own'));
	signIn('a');
	await open().read();
	signIn('b');
	assert.equal(JSON.parse(await open().read()).builds[0].name, 'B own');
	assert.equal(local.raw, state('A private'));
});

test('the same account signing in again keeps mirroring and can import its own copy', async () => {
	const { api, local, open, signIn, seed } = oneBrowser();
	await seed('a', state('A private'));
	signIn('a');
	await open().read();
	signIn(null);
	signIn('a', 2);
	api.docs.delete('a');
	assert.equal(await open().read(), state('A private'));
	assert.deepEqual(api.docs.get('a').state, JSON.parse(state('A private')));
	const again = open();
	const seen = await again.read();
	assert.equal(await again.compareAndSet(seen, state('A renamed')), true);
	assert.equal(local.raw, state('A renamed'));
});

test('a draft held while the account changes is never saved into the new account', async () => {
	const { api, open, signIn, seed } = oneBrowser();
	await seed('a', state('A private'));
	await seed('b', state('B own'));
	signIn('a');
	const session = new BuildSession(open());
	await session.ready;
	signIn('b');
	const draft = choosePart(session.state, 'processors', 'ryzen-5-7600');
	assert.equal(await session.save(draft), false);
	assert.equal(session.dirty, true);
	assert.equal(session.state, draft);
	assert.equal(api.docs.get('b').state.builds[0].name, 'B own');
});

test('a refreshed token for the same account still saves', async () => {
	const { open, signIn } = oneBrowser();
	signIn('a');
	const storage = open();
	await storage.read();
	signIn('a', 2);
	assert.equal(await storage.compareAndSet(null, state('After refresh')), true);
});
