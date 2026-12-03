import type { BuildStorage } from './build-storage';
import { tokenClaims } from './token-claims';

export class UnauthorizedError extends Error {}
export class MfaRequiredError extends UnauthorizedError {}

interface Options {
	baseUrl: string;
	getToken: () => Promise<string | null>;
	fetch?: typeof fetch;
}

async function errorCode(response: Response): Promise<unknown> {
	try {
		return ((await response.clone().json()) as { error?: unknown }).error;
	} catch {
		return undefined;
	}
}

export interface ServerBuildStorage extends BuildStorage {
	account(): string | undefined;
	canImport(): boolean;
}

export function serverBuildStorage({ baseUrl, getToken, fetch: request = fetch }: Options): ServerBuildStorage {
	let last: { version: number; raw: string | null; account: string | undefined } | undefined;

	const call = async (token: string | null, method: string, init: { body?: string; ifMatch?: string } = {}) => {
		if (!token) throw new UnauthorizedError('Not signed in');
		const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
		if (init.body !== undefined) headers['Content-Type'] = 'application/json';
		if (init.ifMatch) headers['If-Match'] = init.ifMatch;
		const response = await request(`${baseUrl}/v1/state`, { method, headers, body: init.body });
		if (response.status === 401) throw new UnauthorizedError('Session rejected');
		if (response.status === 403 && (await errorCode(response)) === 'mfa_required') throw new MfaRequiredError('Finish two-factor setup on the sign-in page to sync your builds');
		return response;
	};

	return {
		account: () => last?.account,
		canImport: () => last?.version === 0,

		async read() {
			const token = await getToken();
			const response = await call(token, 'GET');
			if (!response.ok) throw new Error(`Reading saved builds failed (${response.status})`);
			const body: { version: number; state: unknown } = await response.json();
			const raw = body.state === null ? null : JSON.stringify(body.state);
			last = { version: body.version, raw, account: tokenClaims(token)?.sub };
			return raw;
		},

		async compareAndSet(expected, raw) {
			const seen = last;
			if (!seen || seen.raw !== expected) return false;
			const token = await getToken();
			if (token && tokenClaims(token)?.sub !== seen.account) return false;
			const response = await call(token, 'PUT', { body: JSON.stringify({ state: JSON.parse(raw) }), ifMatch: `"${seen.version}"` });
			if (response.status === 412) {
				last = undefined;
				return false;
			}
			if (!response.ok) throw new Error(`Saving builds failed (${response.status})`);
			const body: { version: number } = await response.json();
			last = { version: body.version, raw, account: seen.account };
			return true;
		},
	};
}
