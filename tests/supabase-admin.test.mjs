import { afterAll, beforeAll, expect, test } from 'bun:test';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scriptPath = new URL('../supabase_admin.sh', import.meta.url).pathname;
const options = { skip: process.platform === 'win32' };

let server;
let dir;
let calls = [];

beforeAll(() => {
	if (options.skip) return;
	server = Bun.serve({
		port: 0,
		hostname: '127.0.0.1',
		fetch(req) {
			const url = new URL(req.url);
			calls.push(`${req.method} ${url.pathname}`);
			if (req.method === 'GET' && url.pathname === '/auth/v1/admin/users') {
				return Response.json({
					users: [
						{ id: 'u-1', email: 'alice@example.com', app_metadata: { role: 'user', providers: ['email'] } },
						{ id: 'u-2', email: 'admin@example.com', app_metadata: { role: 'admin', providers: ['google'] } },
					],
				});
			}
			if (req.method === 'DELETE' && url.pathname.startsWith('/auth/v1/admin/users/')) {
				return Response.json({});
			}
			return new Response('not found', { status: 404 });
		},
	});

	dir = mkdtempSync(join(tmpdir(), 'supabase-admin-'));
	mkdirSync(join(dir, 'deploy'));
	copyFileSync(scriptPath, join(dir, 'supabase_admin.sh'));
	chmodSync(join(dir, 'supabase_admin.sh'), 0o755);
	writeFileSync(
		join(dir, 'deploy/.env'),
		`SUPABASE_URL=http://127.0.0.1:${server.port}\nSUPABASE_SECRET_KEY=sb_secret_test\n`,
	);
});

afterAll(() => {
	server?.stop(true);
	if (dir) rmSync(dir, { recursive: true, force: true });
});

async function run(args, input = '') {
	calls = [];
	const proc = Bun.spawn(['bash', join(dir, 'supabase_admin.sh'), ...args], {
		stdin: new Blob([input]),
		stdout: 'pipe',
		stderr: 'pipe',
		env: { ...process.env, NO_COLOR: '1' },
	});
	const [stdout, stderr, status] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	return { status, stdout, stderr };
}

test('help prints options including --delete-user', options, async () => {
	const res = await run(['-h']);
	expect(res.status).toBe(0);
	expect(res.stdout).toContain('--delete-user EMAIL...');
});

test('--delete-user aborts when confirmation is not y', options, async () => {
	const res = await run(['--delete-user', 'alice@example.com'], 'n\n');
	expect(res.status).not.toBe(0);
	expect(res.stderr).toContain('Aborted');
	expect(calls).toEqual(['GET /auth/v1/admin/users']);
});

test('--delete-user stops before prompting if any email is missing', options, async () => {
	const res = await run(['--delete-user', 'alice@example.com', 'missing@example.com'], 'y\n');
	expect(res.status).not.toBe(0);
	expect(res.stderr).toContain('No account: missing@example.com');
	expect(calls).toEqual(['GET /auth/v1/admin/users']);
});

test('--delete-user deletes matched accounts after confirmation', options, async () => {
	const res = await run(['--delete-user', 'ALICE@example.com'], 'y\n');
	expect(res.status).toBe(0);
	expect(res.stdout).toContain('User deleted: alice@example.com');
	expect(calls).toEqual([
		'GET /auth/v1/admin/users',
		'DELETE /auth/v1/admin/users/u-1',
	]);
});
