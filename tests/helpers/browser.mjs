import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function browserSession(session, asynchronous = false) {
	const evidence = mkdtempSync(join(tmpdir(), `${session}-`));
	let sequence = 0;
	const run = (...args) => {
		if (args[0] === 'eval') args = ['eval', '-b', Buffer.from(args[1]).toString('base64')];
		if (args[0] === 'wait' && args[1] === '--fn') args = ['wait', '--fn', `eval(atob('${Buffer.from(args[2]).toString('base64')}'))`];
		// Single-quoted CSS values survive the Windows .cmd boundary without embedded double quotes.
		if (['click', 'fill', 'select', 'focus'].includes(args[0])) args[1] = args[1].replaceAll('"', "'");
		const cliArgs = ['--headed', '--session', session, ...args];
		let cmd = ['agent-browser', ...cliArgs];
		if (process.platform === 'win32') {
			// Explicit native quotes also keep query separators inside the URL at the .cmd boundary.
			const quoted = cliArgs.map((arg) => `'"${arg.replaceAll('"', '\\"').replaceAll("'", "''")}"'`).join(' ');
			const command = `& agent-browser.cmd ${quoted}; exit $LASTEXITCODE`;
			cmd = ['powershell.exe', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')];
		}
		const output = join(evidence, `${++sequence}.out`);
		const errors = join(evidence, `${sequence}.err`);
		const options = { stdout: Bun.file(output), stderr: Bun.file(errors), timeout: 60_000 };
		const check = (code) => {
			const stdout = readFileSync(output, 'utf8');
			const stderr = readFileSync(errors, 'utf8');
			if (code !== 0) throw new Error(`${args[0]} failed (${code}): ${stderr || stdout}`);
			return stdout;
		};
		// A new browser daemon can inherit pipe handles; files let the CLI exit independently.
		if (asynchronous) return Bun.spawn(cmd, options).exited.then(check);
		return check(Bun.spawnSync(cmd, options).exitCode);
	};
	if (asynchronous) return async (...args) => {
		if (['click', 'fill', 'select', 'focus', 'press'].includes(args[0])) await run('snapshot', '-i');
		return run(...args);
	};
	return (...args) => {
		if (['click', 'fill', 'select', 'focus', 'press'].includes(args[0])) run('snapshot', '-i');
		return run(...args);
	};
}
