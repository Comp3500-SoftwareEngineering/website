import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const exists = (path) => existsSync(new URL(path, import.meta.url));

test('the guide is one markdown page, with no second copy', () => {
	expect(read('../src/pages/guide/index.md')).toStartWith('---\nlayout: ../../layouts/GuideLayout.astro\n---\n');
	expect(exists('../setup.md')).toBe(false);
	expect(exists('../src/pages/guide.astro')).toBe(false);
});

test('the guide has no link that only works inside the repository', () => {
	const targets = [...read('../src/pages/guide/index.md').matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1]);
	expect(targets.filter((target) => !/^(https?:\/\/|#)/.test(target))).toEqual([]);
});

test('code blocks are not highlighted with inline styles, which the security policy blocks', () => {
	expect(read('../astro.config.mjs')).toContain('syntaxHighlight: false');
});

test('every relative link in README.md points to a file that exists', () => {
	const targets = [...read('../README.md').matchAll(/\]\(([^)#\s]+)/g)].map((match) => match[1]).filter((target) => !/^[a-z]+:/.test(target));
	expect(targets.filter((target) => !exists(`../${target}`))).toEqual([]);
});

test('step 10, which the README points to for administrators, explains the admin role', () => {
	expect(read('../README.md')).toContain('step 10 with the role changed to `admin`');
	const step = read('../src/pages/guide/index.md').split(/^## /m).find((part) => part.startsWith('Step 10:'));
	expect(step).toContain('"role":"admin"');
	expect(step).toContain('A Google account needs no code');
	expect(step).not.toContain('Verify two-factor authentication');
});

test('step 10 shows what each role can do before the first role query, and warns that a role replaces the old one', () => {
	const step = read('../src/pages/guide/index.md').split(/^## /m).find((part) => part.startsWith('Step 10:'));
	const beforeQuery = step.slice(0, step.indexOf('```sql'));
	expect(beforeQuery).toContain('- `staff` can use the sample orders and stock.');
	expect(beforeQuery).toContain('- `admin` can do everything `staff` can.');
	expect(beforeQuery).toContain('replaces the one before it');
});

test('the local and online setups are two sections that start closed, with troubleshooting outside them', () => {
	const guide = read('../src/pages/guide/index.md');
	const sections = [...guide.matchAll(/<details>\n<summary>(.*?)<\/summary>\n\n([\s\S]*?)\n\n<\/details>/g)];
	expect(sections.map((section) => section[1])).toEqual(['Local: run it on your computer', 'Remote: put it online']);
	expect(sections[0][2]).toContain('## Step 1: Google project');
	expect(sections[0][2]).toContain('## Step 11:');
	expect(sections[1][2]).toContain('## Step 12: Put it online');
	expect(guide.slice(guide.lastIndexOf('</details>'))).toContain('## If something goes wrong');
});

test('step 10 has SQL editor commands to list accounts, remove a role and reset the 6-digit code', () => {
	const step = read('../src/pages/guide/index.md').split(/^## /m).find((part) => part.startsWith('Step 10:'));
	const queries = [...step.matchAll(/```sql\n([\s\S]*?)```/g)].map((match) => match[1]);
	expect(queries.some((query) => query.startsWith('select') && query.includes('from auth.users'))).toBe(true);
	expect(queries.some((query) => query.includes("raw_app_meta_data - 'role'"))).toBe(true);
	const reset = queries.find((query) => query.startsWith('delete from auth.mfa_factors'));
	expect(reset).toContain('where user_id = (select id from auth.users where email =');
});

test('step 12 gives the address of every page to open, with examples of what to enter', () => {
	const step = read('../src/pages/guide/index.md').split(/^## /m).find((part) => part.startsWith('Step 12:'));
	for (const url of [
		'https://cloud.linode.com/linodes/create',
		'https://github.com/Comp3500-SoftwareEngineering/website/settings/keys',
		'https://one.dash.cloudflare.com/',
		'https://dash.cloudflare.com/?to=/:account/workers-and-pages',
		'/auth/url-configuration',
		'/settings/api-keys',
		'https://console.cloud.google.com/auth/branding',
		'https://console.cloud.google.com/auth/audience',
		'https://api.4realcomputer.com/v1/products',
		'https://store.4realcomputer.com/login/',
	]) expect(step).toContain(url);
	expect(step).toContain('203.0.113.10');
	expect(step).toContain('{"categories":[');
	expect(step).toContain('cloudflared service install <token>');
});
