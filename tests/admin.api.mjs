import assert from 'node:assert/strict';
import { totp } from './helpers/totp.mjs';

const api = process.env.API_URL ?? 'http://localhost:8080';
const issuer = process.env.DEV_ISSUER_URL ?? 'http://localhost:9999';
const adminEmail = process.env.ADMIN_EMAIL ?? 'admin@example.com';
const userEmail = process.env.USER_EMAIL ?? 'user@example.com';

const slug = 'zz-admin-e2e-box';
const box = {
	category: 'cases', code: 'CASE / E2E', kind: 'case', name: 'ZZ Admin E2E Box', price: 'HK$ 999',
	spec: 'created by the admin end-to-end test', specifications: [['Size', 'Mid tower']], match: { supportedFormFactors: ['ATX', 'mATX'] },
};

const json = (token, method, path, body) => fetch(`${path.startsWith('http') ? '' : api}${path}`, {
	method,
	headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body !== undefined && { 'Content-Type': 'application/json' }) },
	body: body === undefined ? undefined : JSON.stringify(body),
});
const login = (email) => json(null, 'POST', `${issuer}/dev/login`, { email }).then((r) => r.json());
const listed = async () => (await (await json(null, 'GET', '/v1/products')).json()).products.find((p) => p.slug === slug);

async function forget(email) {
	const { access_token: token } = await login(email);
	await json(token, 'DELETE', `${issuer}/dev/mfa`);
}

async function signIn(email, stepsAhead = 0) {
	await forget(email);
	const first = await login(email);
	const setup = await (await json(first.access_token, 'POST', `${issuer}/dev/mfa/enroll`)).json();
	const verified = await json(first.access_token, 'POST', `${issuer}/dev/mfa/verify`, { code: totp(setup.secret, { steps: stepsAhead }) });
	assert.equal(verified.status, 200, `${email} could not finish the second factor`);
	return { firstStep: first.access_token, token: (await verified.json()).access_token };
}

async function stateVersion(token) {
	return (await (await json(token, 'GET', '/v1/state')).json()).version;
}

async function saveBuildWith(token, partSlug) {
	const state = { activeId: '1', builds: [{ id: '1', name: 'E2E', parts: partSlug ? { cases: { slug: partSlug, quantity: 1 } } : {} }] };
	const response = await fetch(`${api}/v1/state`, {
		method: 'PUT',
		headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'If-Match': `"${await stateVersion(token)}"` },
		body: JSON.stringify({ state }),
	});
	return response.status;
}

let admin;
let user;
try {
	admin = await signIn(adminEmail);
	user = await signIn(userEmail);

	assert.equal((await json(admin.firstStep, 'PUT', `/v1/admin/products/${slug}`, box)).status, 403, 'an administrator who has not finished the second factor is refused');
	assert.equal((await json(user.token, 'PUT', `/v1/admin/products/${slug}`, box)).status, 403, 'an ordinary user is refused');
	assert.equal((await json(user.token, 'DELETE', `/v1/admin/products/${slug}`)).status, 403);
	assert.equal((await json(null, 'PUT', `/v1/admin/products/${slug}`, box)).status, 401);
	assert.equal(await listed(), undefined, 'refused requests change nothing');
	console.log('Only an administrator with a second factor can change products.');

	assert.equal(await saveBuildWith(user.token, slug), 422, 'a product that does not exist cannot be in a build');
	const created = await json(admin.token, 'PUT', `/v1/admin/products/${slug}`, box);
	assert.equal(created.status, 201);
	assert.deepEqual(await created.json(), { slug, created: true });
	assert.equal((await listed()).price, 'HK$ 999', 'the public list shows the product at once');
	assert.equal(await saveBuildWith(user.token, slug), 200, 'builds may use it at once');
	console.log('A new product is live at once, in the list and in build validation.');

	const changed = await json(admin.token, 'PUT', `/v1/admin/products/${slug}`, { ...box, price: 'HK$ 1,111' });
	assert.equal(changed.status, 200);
	assert.equal((await changed.json()).created, false);
	assert.equal((await listed()).price, 'HK$ 1,111');

	const invalid = await json(admin.token, 'PUT', `/v1/admin/products/${slug}`, { ...box, price: 'HK$ 9.99' });
	assert.equal(invalid.status, 422);
	assert.match((await invalid.json()).message, /price/);
	assert.equal((await listed()).price, 'HK$ 1,111', 'a refused edit keeps the old product');
	const wrongSlug = await json(admin.token, 'PUT', '/v1/admin/products/not-the-name', box);
	assert.equal(wrongSlug.status, 422);
	console.log('An update replaces the product and a bad one is refused with the field named.');

	assert.equal((await json(admin.token, 'DELETE', `/v1/admin/products/${slug}`)).status, 204);
	assert.equal((await json(admin.token, 'DELETE', `/v1/admin/products/${slug}`)).status, 204, 'deleting twice is fine');
	assert.equal(await listed(), undefined);
	assert.equal(await saveBuildWith(user.token, slug), 422, 'builds can no longer use a deleted product');
	console.log('A deleted product is gone at once.');
	console.log('Admin passed.');
} finally {
	if (admin) await json(admin.token, 'DELETE', `/v1/admin/products/${slug}`);
	if (user) await json(user.token, 'DELETE', '/v1/me');
	for (const email of [adminEmail, userEmail]) await forget(email).catch(() => undefined);
}
