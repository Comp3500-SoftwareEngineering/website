import { expect, test } from 'bun:test';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { previewHost } from '../preview-router/index.js';

const workflow = Bun.YAML.parse(readFileSync(new URL('../.github/workflows/preview-comment.yml', import.meta.url), 'utf8'));
const job = workflow.jobs.comment;
const step = job.steps.find((item) => item.run);

function run(branch, sha = '0123456789abcdef0123456789abcdef01234567') {
	const dir = mkdtempSync(join(tmpdir(), 'preview-comment-'));
	const log = join(dir, 'calls');
	writeFileSync(join(dir, 'gh'), `#!/usr/bin/env bash\nprintf '%s\\n' "$*" >> "${log}"\n`);
	chmodSync(join(dir, 'gh'), 0o755);
	const result = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', step.run], { cwd: dir, encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, BRANCH: branch, HEAD_SHA: sha, PR_NUMBER: '7' } });
	const calls = existsSync(log) ? readFileSync(log, 'utf8') : '';
	rmSync(dir, { recursive: true, force: true });
	return { status: result.status, calls };
}
const options = { skip: process.platform === 'win32' };

test('it runs for every push to a pull request from this repository, newest run winning', () => {
	expect(workflow.on).toEqual({ pull_request: { types: ['opened', 'reopened', 'synchronize'] } });
	expect(workflow.concurrency).toEqual({ group: 'preview-comment-${{ github.event.pull_request.number }}', 'cancel-in-progress': true });
	expect(step.env.HEAD_SHA).toBe('${{ github.event.pull_request.head.sha }}');
	expect(job.if).toMatch(/head\.repo\.full_name == github\.repository/);
	expect(job.permissions).toEqual({ 'pull-requests': 'write' });
	expect(job.steps.some((item) => item.uses)).toBe(false);
	expect(step.run).not.toContain('${{');
	expect(JSON.stringify(workflow)).not.toContain('secrets.');
});

test('the address in the comment is one the router forwards', options, () => {
	for (const [branch, name] of [['feat/website-compliance', 'feat-website-compliance'], ['UI/UXimprovement', 'ui-uximprovement']]) {
		const { status, calls } = run(branch);
		expect(status).toBe(0);
		expect(calls).toStartWith('pr comment 7 --edit-last --create-if-none --body ');
		const url = calls.match(/https:\/\/\S+/)[0];
		expect(url).toBe(`https://${name}-dev-store.4realcomputer.com`);
		expect(previewHost(new URL(url).hostname)).toBe(`${name}-website.ummit.workers.dev`);
	}
});

test('the one comment names the head the address should show, and says Cloudflare links stay old', options, () => {
	const { calls } = run('feat/x', 'abcdef1234567890abcdef1234567890abcdef12');
	expect(calls).toContain('https://feat-x-dev-store.4realcomputer.com');
	expect(calls).toContain('Latest commit: abcdef1 ');
	expect(calls).not.toContain('abcdef12');
	expect(calls).toContain('one fixed build');
});

test('a hostile branch name cannot change the command or the domain', options, () => {
	const { calls } = run('x"; gh pr merge 1 #$(id).evil.test/');
	expect(calls.match(/^pr comment/gm).length).toBe(1);
	expect(calls).toContain('https://x-gh-pr-merge-1-id-evil-test-dev-store.4realcomputer.com');
});

test('no address is posted when there is no usable name or it is too long for DNS', options, () => {
	for (const branch of ['///', `feat/${'a'.repeat(60)}`]) {
		const { status, calls } = run(branch);
		expect(status).toBe(0);
		expect(calls).toBe('');
	}
});
