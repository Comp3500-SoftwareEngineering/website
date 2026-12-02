import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const supabase = { SUPABASE_URL: 'https://ref.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' };

function run(script, { envFile = '', override = true, env = {}, args = [] } = {}) {
	const dir = mkdtempSync(join(tmpdir(), 'restart-test-'));
	const log = join(dir, 'calls.log');
	mkdirSync(join(dir, 'deploy'));
	mkdirSync(join(dir, 'bin'));
	copyFileSync(join(root, script), join(dir, script));
	writeFileSync(join(dir, 'deploy/docker-compose.yml'), 'services: {}\n');
	writeFileSync(join(dir, 'deploy/.env'), `MONGO_APP_PASSWORD=x\n${envFile}`);
	if (override) writeFileSync(join(dir, 'deploy/docker-compose.override.yml'), 'services: {}\n');
	const record = 'echo "$(basename "$0") $* | issuer=$SUPABASE_ISSUER origins=$ALLOWED_ORIGINS api=$PUBLIC_API_URL dev=$PUBLIC_DEV_ISSUER_URL url=$PUBLIC_SUPABASE_URL key=$PUBLIC_SUPABASE_PUBLISHABLE_KEY" >> "$CALLS"';
	for (const tool of ['docker', 'bun', 'curl', 'open']) {
		writeFileSync(join(dir, 'bin', tool), `#!/bin/sh\n${record}\n`);
		chmodSync(join(dir, 'bin', tool), 0o755);
	}
	const result = spawnSync('bash', [script, ...args], { cwd: dir, encoding: 'utf8', env: { PATH: `${join(dir, 'bin')}:${process.env.PATH}`, CALLS: log, ...env } });
	const calls = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
	rmSync(dir, { recursive: true, force: true });
	return { status: result.status, output: result.stdout + result.stderr, calls };
}

const up = (calls) => calls.find((call) => call.startsWith('docker compose') && call.includes(' up '));
const site = (calls) => calls.find((call) => call.startsWith('bun run astro dev --background'));
const lines = (values) => Object.entries(values).map(([name, value]) => `${name}=${value}\n`).join('');

for (const script of ['restart.sh', 'restart-macos.sh']) {
	const options = { skip: process.platform === 'win32' };

	test(`${script} without Supabase values starts the local test sign-in`, options, () => {
		const { status, output, calls } = run(script);
		assert.equal(status, 0, output);
		assert.match(up(calls), /^docker compose up -d --build \|/);
		assert.match(site(calls), /api=http:\/\/localhost:8080 dev=http:\/\/localhost:9999 url= key=$/);
	});

	test(`${script} with Supabase values in deploy/.env starts real sign-in`, options, () => {
		const { status, output, calls } = run(script, { envFile: lines(supabase), override: false });
		assert.equal(status, 0, output);
		assert.match(up(calls), /^docker compose -f docker-compose\.yml up -d --build --remove-orphans \| issuer=https:\/\/ref\.supabase\.co\/auth\/v1 origins=http:\/\/localhost:4321 /);
		assert.match(site(calls), /api=http:\/\/localhost:8080 dev= url=https:\/\/ref\.supabase\.co key=sb_publishable_test$/);
		assert.ok(!calls.some((call) => call.includes('9999')), 'no local issuer in real mode');
		assert.match(output, /Supabase/);
	});

	test(`${script} accepts a trailing slash, quotes and Windows line endings`, options, () => {
		const { calls } = run(script, { envFile: 'SUPABASE_URL="https://ref.supabase.co/"\r\nSUPABASE_PUBLISHABLE_KEY=sb_publishable_test\r\n' });
		assert.match(up(calls), /issuer=https:\/\/ref\.supabase\.co\/auth\/v1 /);
		assert.match(site(calls), /url=https:\/\/ref\.supabase\.co key=sb_publishable_test$/);
	});

	test(`${script} refuses half a Supabase setup instead of guessing`, options, () => {
		for (const name of Object.keys(supabase)) {
			const { status, output, calls } = run(script, { envFile: lines({ [name]: supabase[name] }) });
			assert.notEqual(status, 0);
			assert.match(output, /SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY/);
			assert.equal(up(calls), undefined);
		}
	});

	test(`${script} refuses a secret key`, options, () => {
		const { status, output, calls } = run(script, { envFile: lines({ ...supabase, SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abc' }) });
		assert.notEqual(status, 0);
		assert.match(output, /publishable/);
		assert.ok(!output.includes('sb_secret_abc'));
		assert.equal(up(calls), undefined);
	});
}
