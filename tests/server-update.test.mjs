import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../server-update.sh', import.meta.url));
const options = { skip: process.platform === 'win32' };
const up = 'docker compose -f deploy/docker-compose.yml up -d --build --wait';

function run({ backup = 0, git = 0, envFile = true } = {}) {
	const dir = mkdtempSync(join(tmpdir(), 'server-update-test-'));
	const log = join(dir, 'calls.log');
	mkdirSync(join(dir, 'deploy'));
	mkdirSync(join(dir, 'bin'));
	copyFileSync(script, join(dir, 'server-update.sh'));
	if (envFile) writeFileSync(join(dir, 'deploy/.env'), '');
	const stub = (name, status) => {
		writeFileSync(join(dir, 'bin', name), `#!/bin/sh\necho "${name}\${*:+ $*}" >> "$CALLS"\nexit ${status}\n`);
		chmodSync(join(dir, 'bin', name), 0o755);
	};
	stub('docker', 0);
	stub('git', git);
	if (backup !== null) stub('backup', backup);
	const result = spawnSync('sh', [join(dir, 'server-update.sh')], { cwd: tmpdir(), encoding: 'utf8', env: { PATH: `${join(dir, 'bin')}:${process.env.PATH}`, CALLS: log, BACKUP: join(dir, 'bin/backup') } });
	const calls = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
	rmSync(dir, { recursive: true, force: true });
	return { status: result.status, output: result.stdout + result.stderr, calls };
}

test('server-update.sh backs up, pulls, then rebuilds without the local override', options, () => {
	const { status, output, calls } = run();
	assert.equal(status, 0, output);
	assert.deepEqual(calls, ['backup', 'git pull --ff-only', up]);
});

test('server-update.sh stops when the backup fails or is missing', options, () => {
	for (const [backup, expected] of [[1, ['backup']], [null, []]]) {
		const { status, calls } = run({ backup });
		assert.notEqual(status, 0);
		assert.deepEqual(calls, expected);
	}
});

test('server-update.sh does not rebuild when the pull fails', options, () => {
	const { status, calls } = run({ git: 1 });
	assert.notEqual(status, 0);
	assert.deepEqual(calls, ['backup', 'git pull --ff-only']);
});

test('server-update.sh refuses a checkout without deploy/.env', options, () => {
	const { status, calls } = run({ envFile: false });
	assert.notEqual(status, 0);
	assert.deepEqual(calls, []);
});
