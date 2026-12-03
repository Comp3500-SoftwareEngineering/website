import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BuildSession } from '../src/lib/build-session.ts';
import { MfaRequiredError, serverBuildStorage, UnauthorizedError } from '../src/lib/build-server-storage.ts';
import { choosePart, serialize } from '../src/lib/custom-build.ts';

function fakeApi({ users = { 'token-a': 'a', 'token-b': 'b' } } = {}) {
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

const testAccount = (token = 'token-a', id = token) => ({ id, token });
const client = (api, token = 'token-a') => serverBuildStorage({
	baseUrl: 'http://api.test',
	accountId: token,
	getAccount: async () => testAccount(token),
	fetch: api.fetch,
});
const state = (name = 'Build 1') => serialize({ activeId: '1', builds: [{ id: '1', name, parts: {} }] });
const withCpu = () => serialize(choosePart(JSON.parse(state()), 'processors', 'ryzen-5-7600'));

test('an account with nothing saved reads null, saves, and reads its own state back', async () => {
	const api = fakeApi();
	const storage = client(api);
	assert.equal(await storage.read(), null);
	assert.equal(await storage.compareAndSet(null, state()), true);
	assert.deepEqual(JSON.parse(await storage.read()), JSON.parse(state()));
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
	assert.ok(api.calls.every((call) => call.headers.Authorization === 'Bearer token-a'));
	assert.ok(api.calls.every((call) => call.url === 'http://api.test/v1/state'));
});

test('users never see each other\'s saved builds', async () => {
	const api = fakeApi();
	const a = client(api, 'token-a');
	const b = client(api, 'token-b');
	await a.read();
	await a.compareAndSet(null, state('A only'));
	assert.equal(await b.read(), null);
});

test('a missing or rejected token throws UnauthorizedError instead of reporting a conflict', async () => {
	const api = fakeApi();
	const none = serverBuildStorage({ baseUrl: 'http://api.test', accountId: 'a', getAccount: async () => null, fetch: api.fetch });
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
	const flaky = serverBuildStorage({ baseUrl: 'http://api.test', accountId: 'token-a', getAccount: async () => testAccount(), fetch: (u, i) => api.fetch(u, i) });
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

test('clearing synced builds rejects stale saves and allows a new build after a fresh read', async () => {
	const api = fakeApi();
	api.docs.set('a', { version: 1, state: JSON.parse(withCpu()) });
	const storage = client(api);
	const seen = await storage.read();

	api.docs.set('a', { version: 2, state: null });
	assert.equal(await storage.compareAndSet(seen, state('Stale tab')), false);
	const reopened = client(api);
	assert.equal(await reopened.read(), null);
	assert.deepEqual(api.docs.get('a'), { version: 2, state: null });
	assert.equal(await reopened.compareAndSet(null, state('New build')), true);
	assert.deepEqual(api.docs.get('a'), { version: 3, state: JSON.parse(state('New build')) });
});

test('a tab cannot read or save with a different account, even when both versions match', async () => {
	const api = fakeApi();
	let account = testAccount('token-a', 'a');
	const storage = serverBuildStorage({
		baseUrl: 'http://api.test', accountId: 'a', getAccount: async () => account, fetch: api.fetch,
	});
	assert.equal(await storage.read(), null);

	account = testAccount('token-b', 'b');
	await assert.rejects(() => storage.compareAndSet(null, withCpu()), UnauthorizedError);
	await assert.rejects(() => storage.read(), UnauthorizedError);
	assert.equal(api.calls.length, 1);
	assert.equal(await client(api, 'token-b').read(), null);
});

test('token refresh for the same account still allows a save', async () => {
	const api = fakeApi({ users: { 'token-a': 'a', 'token-refreshed': 'a' } });
	let account = testAccount('token-a', 'a');
	const storage = serverBuildStorage({
		baseUrl: 'http://api.test', accountId: 'a', getAccount: async () => account, fetch: api.fetch,
	});
	await storage.read();
	account = testAccount('token-refreshed', 'a');
	assert.equal(await storage.compareAndSet(null, withCpu()), true);
	assert.deepEqual(api.docs.get('a').state, JSON.parse(withCpu()));
});

const refuse = (status, body) => async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('a sign-in that still owes a second factor is told apart from a rejected session', async () => {
	const storage = client({ fetch: refuse(403, { error: 'mfa_required' }) });
	await assert.rejects(() => storage.read(), (error) => error instanceof MfaRequiredError && error instanceof UnauthorizedError && /two-factor/i.test(error.message));
});

test('other forbidden answers are real errors, not a sign-in problem', async () => {
	for (const body of [{ error: 'forbidden' }, {}, { error: 'mfa_required_not' }]) {
		const storage = client({ fetch: refuse(403, body) });
		await assert.rejects(() => storage.read(), (error) => !(error instanceof UnauthorizedError) && /403/.test(error.message));
	}
});
