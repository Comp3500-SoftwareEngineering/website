import type { StaffData } from './staff-demo';

export class StaffConflict extends Error {}

interface Options {
	baseUrl: string;
	getToken: () => Promise<string | null>;
	fetch?: typeof fetch;
}

export function staffStore({ baseUrl, getToken, fetch: request = fetch }: Options) {
	let version: number | undefined;

	const call = async (method: string, init: { body?: string; headers?: Record<string, string> } = {}) => {
		const token = await getToken();
		if (!token) throw new Error('Sign in to use the staff portal.');
		const response = await request(`${baseUrl}/v1/staff/data`, { method, body: init.body, headers: { Authorization: `Bearer ${token}`, ...init.headers } });
		if (response.status === 412) {
			version = undefined;
			throw new StaffConflict('Someone else saved first.');
		}
		if (!response.ok) throw new Error(`The staff data request failed (${response.status}).`);
		return response.json();
	};
	const adopt = (body: { version: number; data: StaffData }) => {
		version = body.version;
		return body.data;
	};

	return {
		load: async () => adopt(await call('GET')),
		reset: async () => adopt(await call('DELETE')),
		async save(data: StaffData) {
			if (version === undefined) throw new StaffConflict('Load the latest data before saving.');
			const body = await call('PUT', { body: JSON.stringify({ data }), headers: { 'Content-Type': 'application/json', 'If-Match': `"${version}"` } });
			version = body.version;
		},
	};
}

export type StaffStore = ReturnType<typeof staffStore>;
