import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const workflow = Bun.YAML.parse(readFileSync(new URL('../.github/workflows/checks.yml', import.meta.url), 'utf8'));
const jobs = Object.values(workflow.jobs);
const steps = jobs.flatMap((job) => job.steps);
const runs = steps.filter((step) => step.run).map((step) => step.run);

test('checks run for every pull request and every push to main', () => {
	expect(Object.keys(workflow.on).sort()).toEqual(['pull_request', 'push']);
	expect(workflow.on.push.branches).toEqual(['main']);
});

test('CI runs the same script as a commit, after installing exactly the locked packages', () => {
	expect(runs).toEqual(['bun install --frozen-lockfile', './unit-checking.sh']);
});

test('pull request code gets a read-only token and no secrets', () => {
	expect(workflow.permissions).toEqual({ contents: 'read' });
	expect(jobs.some((job) => job.permissions)).toBe(false);
	expect(JSON.stringify(workflow)).not.toContain('secrets.');
	expect(steps.find((step) => step.uses?.startsWith('actions/checkout@')).with).toEqual({ 'persist-credentials': false });
});

test('every action is pinned to a full commit', () => {
	for (const step of steps.filter((item) => item.uses)) expect(step.uses).toMatch(/@[0-9a-f]{40}$/);
});

test('the Go and Bun versions are not left to chance', () => {
	expect(steps.find((step) => step.uses?.startsWith('actions/setup-go@')).with['go-version-file']).toBe('backend/go.mod');
	expect(steps.find((step) => step.uses?.startsWith('oven-sh/setup-bun@')).with['bun-version']).toMatch(/^\d+\.\d+\.\d+$/);
});
