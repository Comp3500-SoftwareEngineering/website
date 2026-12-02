import type { BuildStorage } from './build-storage';
import type { BuildAccount } from './auth';

export class UnauthorizedError extends Error {}

interface Options {
	baseUrl: string;
	accountId: string;
	getAccount: () => Promise<BuildAccount | null>;
	fetch?: typeof fetch;
}

export function serverBuildStorage({ baseUrl, accountId, getAccount, fetch: request = fetch }: Options): BuildStorage {
	let last: { version: number; raw: string | null } | undefined;

	const call = async (method: string, init: { body?: string; ifMatch?: string } = {}) => {
		const account = await getAccount();
		if (account?.id !== accountId) throw new UnauthorizedError('The build account has changed');
		const headers: Record<string, string> = { Authorization: `Bearer ${account.token}` };
		if (init.body !== undefined) headers['Content-Type'] = 'application/json';
		if (init.ifMatch) headers['If-Match'] = init.ifMatch;
		const response = await request(`${baseUrl}/v1/state`, { method, headers, body: init.body });
		if (response.status === 401) throw new UnauthorizedError('Session rejected');
		return response;
	};

	return {
		async read() {
			const response = await call('GET');
			if (!response.ok) throw new Error(`Reading saved builds failed (${response.status})`);
			const body: { version: number; state: unknown } = await response.json();
			const raw = body.state === null ? null : JSON.stringify(body.state);
			last = { version: body.version, raw };
			return raw;
		},

		async compareAndSet(expected: string | null, raw: string) {
			if (!last || last.raw !== expected) return false;
			const response = await call('PUT', { body: JSON.stringify({ state: JSON.parse(raw) }), ifMatch: `"${last.version}"` });
			if (response.status === 412) {
				last = undefined;
				return false;
			}
			if (!response.ok) throw new Error(`Saving builds failed (${response.status})`);
			const body: { version: number } = await response.json();
			last = { version: body.version, raw };
			return true;
		},
	};
}
