import { expect, test } from 'bun:test';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = (path) => new URL(`../${path}`, import.meta.url).pathname;
const options = { skip: process.platform === 'win32' };

function run({ fail = '', missing = [], env = {} } = {}) {
	const dir = mkdtempSync(join(tmpdir(), 'unit-checking-'));
	mkdirSync(join(dir, 'bin'));
	mkdirSync(join(dir, 'backend'));
	copyFileSync(root('unit-checking.sh'), join(dir, 'unit-checking.sh'));
	writeFileSync(join(dir, 'backend/Dockerfile'), 'FROM scratch\n');
	const log = join(dir, 'calls');
	for (const tool of ['bash', 'basename']) symlinkSync(Bun.which(tool), join(dir, 'bin', tool));
	for (const tool of ['bun', 'go', 'gofmt', 'docker'].filter((name) => !missing.includes(name))) {
		writeFileSync(join(dir, 'bin', tool), `#!/usr/bin/env bash\ncall="$(basename "$0") $*"\nprintf '%s|%s\\n' "$call" "$GIT_DIR" >> "${log}"\n[[ -n "$FAIL" && $call == "$FAIL"* ]] && exit 1\n[[ $(basename "$0") == gofmt && -n "$UNFORMATTED" ]] && echo "$UNFORMATTED"\nexit 0\n`);
		chmodSync(join(dir, 'bin', tool), 0o755);
	}
	const result = spawnSync(Bun.which('bash'), ['unit-checking.sh'], { cwd: dir, encoding: 'utf8', env: { PATH: join(dir, 'bin'), FAIL: fail, ...env } });
	const lines = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
	rmSync(dir, { recursive: true, force: true });
	return { status: result.status, output: result.stdout + result.stderr, calls: lines.map((line) => line.split('|')[0]).filter((call) => call !== 'docker info'), gitDirs: lines.map((line) => line.split('|')[1]) };
}

const all = ['bun run check', 'bun test', 'bun run build', 'gofmt -l .', 'go vet ./...', 'go test ./...', 'docker build --quiet --target api --tag unit-checking/api backend', 'docker build --quiet --target devissuer --tag unit-checking/devissuer backend'];

test('every check runs, in order', options, () => {
	const { status, calls, output } = run();
	expect(status, output).toBe(0);
	expect(calls).toEqual(all);
});

test('the first failure stops the run and names the step', options, () => {
	for (const [index, step] of all.entries()) {
		const { status, calls, output } = run({ fail: step });
		expect(status, step).not.toBe(0);
		expect(calls, step).toEqual(all.slice(0, index + 1));
		expect(output).toContain(`failed: ${step}`);
	}
});

test('an unformatted Go file stops the run and is named', options, () => {
	const { status, calls, output } = run({ env: { UNFORMATTED: 'internal/httpapi/server.go' } });
	expect(status).not.toBe(0);
	expect(output).toContain('failed: gofmt -l . internal/httpapi/server.go');
	expect(calls.at(-1)).toBe('gofmt -l .');
});

test('a missing tool stops the run before anything is half checked', options, () => {
	for (const tool of ['bun', 'go', 'docker']) {
		const { status, calls, output } = run({ missing: [tool] });
		expect(status, tool).not.toBe(0);
		expect(output).toContain(`missing: ${tool}`);
		expect(calls).toEqual([]);
	}
});

test('a stopped Docker daemon is reported before any check', options, () => {
	const { status, calls, output } = run({ fail: 'docker info' });
	expect(status).not.toBe(0);
	expect(output).toContain('Docker daemon is not running');
	expect(calls).toEqual([]);
});

test('git variables of the commit in progress do not reach the checks', options, () => {
	const { gitDirs } = run({ env: { GIT_DIR: '/somewhere/.git' } });
	expect(gitDirs.every((value) => value === '')).toBe(true);
});

test('the pre-commit hook is executable and runs the script', options, () => {
	const hook = root('.githooks/pre-commit');
	expect(statSync(hook).mode & 0o111).not.toBe(0);
	expect(statSync(root('unit-checking.sh')).mode & 0o111).not.toBe(0);
	expect(readFileSync(hook, 'utf8')).toContain('unit-checking.sh');
});
