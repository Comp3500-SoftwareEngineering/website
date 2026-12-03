import { browserSession } from './helpers/browser.mjs';

const site = process.env.TEST_URL ?? 'http://localhost:4321';
const port = Number(process.env.FAKE_SUPABASE_PORT ?? 19993);
const key = 'sb-127-auth-token';
const browser = browserSession(`storefront-supabase-${process.pid}`, true);

const server = { factors: [], enrolled: 0, removed: 0, failEnroll: false, role: undefined };
const reset = (changes = {}) => Object.assign(server, { factors: [], enrolled: 0, removed: 0, failEnroll: false, role: undefined }, changes);

const jwt = (claims) => ['{"alg":"HS256","typ":"JWT"}', JSON.stringify(claims), 'signature'].map((part) => Buffer.from(part).toString('base64url')).join('.');
const user = () => ({ id: 'user-1', aud: 'authenticated', email: 'dev@example.com', factors: server.factors });
const expires = Math.floor(Date.now() / 1000) + 3600;
const halfSession = () => JSON.stringify({
	access_token: jwt({ sub: 'user-1', aal: 'aal1', amr: [{ method: 'otp' }], exp: expires, session_id: 'session-1' }),
	refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: expires, user: user(),
});

const fullSession = (aal, methods) => ({
	access_token: jwt({ sub: 'user-1', aal, amr: methods.map((method) => ({ method })), app_metadata: { role: server.role }, exp: expires, session_id: 'session-2' }),
	refresh_token: 'refresh-2', token_type: 'bearer', expires_in: 3600, expires_at: expires, user: user(),
});

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS' };
const reply = (body, status = 200) => Response.json(body, { status, headers: cors });
const fake = Bun.serve({
	port,
	hostname: '127.0.0.1',
	fetch(request) {
		const { pathname } = new URL(request.url);
		if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
		if (pathname === '/auth/v1/user') return reply(user());
		if (pathname === '/auth/v1/logout') return new Response(null, { status: 204, headers: cors });
		if (pathname.endsWith('/challenge')) return reply({ id: 'challenge-1', type: 'totp', expires_at: expires });
		if (pathname.endsWith('/verify')) return reply(fullSession('aal2', ['totp', 'otp']));
		if (pathname === '/auth/v1/token') return reply(fullSession('aal1', ['oauth']));
		if (pathname === '/auth/v1/factors') {
			if (server.failEnroll) return reply({ code: 'unexpected_failure', message: 'enrolment is down' }, 500);
			const id = `factor-${++server.enrolled}`;
			server.factors.push({ id, factor_type: 'totp', status: 'unverified' });
			return reply({ id, type: 'totp', totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg"/>', secret: `SECRET${server.enrolled}`, uri: 'otpauth://totp/test' } });
		}
		if (request.method === 'DELETE' && pathname.startsWith('/auth/v1/factors/')) {
			server.removed++;
			server.factors = server.factors.filter((factor) => !pathname.endsWith(factor.id));
			return reply({ id: 'removed' });
		}
		return reply({ message: `unexpected ${request.method} ${pathname}` }, 404);
	},
});

const wait = (condition) => browser('wait', '--fn', condition);
const check = (source) => browser('eval', `(() => { ${source} })()`);
const shown = (selector) => `Boolean(document.querySelector('${selector}')?.checkVisibility())`;
const signInHalfway = async () => {
	await browser('open', `${site}/build/`);
	await check(`localStorage.clear(); localStorage.setItem('${key}', ${JSON.stringify(halfSession())});`);
	await browser('open', `${site}/login/`);
};

const cases = {
	async 'a failed setup still offers a way out'() {
		reset({ failEnroll: true });
		await signInHalfway();
		await wait("document.querySelector('#auth-status').textContent.includes('Could not set up')");
		await check(`if (!${shown('#auth-sign-out')}) throw Error('No way out: no sign-out button after the setup failed');`);
		await browser('click', '#auth-sign-out');
		await wait(shown('#auth-form'));
	},
	async 'the code screen closes when the session ends elsewhere'() {
		reset();
		await signInHalfway();
		await wait(shown('#mfa-panel'));
		await check(`localStorage.removeItem('${key}'); new BroadcastChannel('${key}').postMessage({ event: 'SIGNED_OUT', session: null });`);
		await wait(shown('#auth-form'));
		await browser('wait', '500');
		await check(`if (${shown('#mfa-panel')}) throw Error('The code screen stays open after the session ended');`);
	},
	async 'a second login tab does not replace the authenticator being set up'() {
		reset();
		await signInHalfway();
		await wait(shown('#mfa-panel'));
		await browser('tab', 'new', `${site}/login/`);
		await wait("document.querySelector('#auth-status')?.textContent.length > 0 || " + shown('#mfa-panel'));
		await browser('wait', '800');
		if (server.enrolled !== 1 || server.removed !== 0) throw Error(`The second tab replaced the authenticator: ${server.enrolled} enrolled, ${server.removed} removed`);
		await check(`if (${shown('#mfa-panel')}) throw Error('Two tabs show a code screen');`);
		await browser('tab', 'close', 't1');
		await browser('reload');
		await wait(shown('#mfa-panel'));
	},
	async 'leaving the code screen and coming back shows it again'() {
		reset();
		await signInHalfway();
		await wait(shown('#mfa-panel'));
		await browser('click', "header nav a[href='/build/']");
		await wait("location.pathname === '/build/'");
		await browser('click', "header nav a[href='/login/']");
		await wait(shown('#mfa-panel'));
	},
};

const finishCode = async (role) => {
	reset({ role });
	await signInHalfway();
	await wait(shown('#mfa-panel'));
	await browser('fill', '#mfa-code', '123456');
	await browser('click', '#mfa-form button[type="submit"]');
};
const returnFromGoogle = async (role) => {
	reset({ role });
	await browser('open', `${site}/build/`);
	await check(`localStorage.clear(); localStorage.setItem('${key}-code-verifier', JSON.stringify('verifier'));`);
	await browser('open', `${site}/login/?code=abc`);
};
const stays = async () => {
	await wait("document.querySelector('#auth-user').textContent.startsWith('Signed in')");
	await browser('wait', '800');
	await check("if (location.pathname !== '/login/') throw Error('A customer was sent to ' + location.pathname);");
};

Object.assign(cases, {
	async 'staff land on the portal after entering the code'() {
		await finishCode('staff');
		await wait("location.pathname === '/staff/' && document.querySelector('#staff-content h2')?.textContent === 'Staff data is unavailable'");
	},
	async 'a customer stays on the sign-in page after entering the code'() {
		await finishCode(undefined);
		await stays();
	},
	async 'staff land on the portal after returning from Google'() {
		await returnFromGoogle('staff');
		await wait("location.pathname === '/staff/' && document.querySelector('#staff-content h2')?.textContent === 'Staff data is unavailable'");
	},
	async 'a Google administrator can step up with TOTP for privileged operations'() {
		await returnFromGoogle('admin');
		await wait("location.pathname === '/staff/'");
		await browser('open', `${site}/login/?mfa=admin`);
		await wait(shown('#mfa-panel'));
		await browser('fill', '#mfa-code', '123456');
		await browser('click', '#mfa-form button[type="submit"]');
		await wait("location.pathname === '/staff/'");
		await check(`const token = JSON.parse(localStorage.getItem('${key}')).access_token;
			if (JSON.parse(atob(token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))).aal !== 'aal2')
				throw Error('The administrator did not receive an aal2 session');`);
	},
	async 'a customer returning from Google stays'() {
		await returnFromGoogle(undefined);
		await stays();
	},
});

let failed = 0;
for (const [name, run] of Object.entries(cases)) {
	try {
		await run();
		console.log(`pass: ${name}`);
	} catch (error) {
		failed++;
		console.log(`FAIL: ${name}\n      ${String(error.message).split('\n')[0]}`);
	}
	await browser('close');
}
fake.stop(true);
if (failed) process.exit(1);
console.log('Supabase login screen passed.');
