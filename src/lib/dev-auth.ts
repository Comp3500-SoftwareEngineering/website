const KEY = 'comp3500.dev-session';
const SKEW_MS = 30_000;

export interface DevSession {
	accessToken: string;
	email: string;
	expiresAt: number;
}

export function devSession(now = Date.now()): DevSession | null {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
		if (typeof parsed !== 'object' || parsed === null) return null;
		const { accessToken, email, expiresAt } = parsed as Record<string, unknown>;
		if (typeof accessToken !== 'string' || typeof email !== 'string' || typeof expiresAt !== 'number' || expiresAt - SKEW_MS <= now) {
			localStorage.removeItem(KEY);
			return null;
		}
		return { accessToken, email, expiresAt };
	} catch {
		return null;
	}
}

export async function devLogin(issuerUrl: string, email: string): Promise<DevSession> {
	const response = await fetch(`${issuerUrl}/dev/login`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ email }),
	});
	if (response.status === 403) throw new Error('This email is not on the local allow-list.');
	if (!response.ok) throw new Error(`Local sign-in failed (${response.status}).`);
	const body: { access_token: string; expires_in: number } = await response.json();
	const session = { accessToken: body.access_token, email: email.trim().toLowerCase(), expiresAt: Date.now() + body.expires_in * 1000 };
	localStorage.setItem(KEY, JSON.stringify(session));
	return session;
}

export function devLogout(): void {
	localStorage.removeItem(KEY);
}
