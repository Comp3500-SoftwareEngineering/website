import type { SecondFactor } from './mfa';
import { qrSvgDataUri } from './qr';

const KEY = 'comp3500.dev-session';
const SKEW_MS = 30_000;

export interface DevSession {
	accessToken: string;
	email: string;
	expiresAt: number;
}

export interface FirstFactor {
	token: string;
	email: string;
	enrolled: boolean;
}

interface TokenResponse {
	access_token: string;
	expires_in: number;
	mfa: { enrolled: boolean };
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

export async function devLogin(issuerUrl: string, email: string): Promise<FirstFactor> {
	const response = await fetch(`${issuerUrl}/dev/login`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ email }),
	});
	if (response.status === 403) throw new Error('This email is not on the local allow-list.');
	if (!response.ok) throw new Error(`Local sign-in failed (${response.status}).`);
	const body: TokenResponse = await response.json();
	return { token: body.access_token, email: email.trim().toLowerCase(), enrolled: body.mfa.enrolled };
}

export async function devSecondFactor(issuerUrl: string, first: FirstFactor): Promise<SecondFactor> {
	const call = (path: string, body?: unknown) =>
		fetch(`${issuerUrl}/dev/mfa/${path}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${first.token}` },
			body: body === undefined ? undefined : JSON.stringify(body),
		});

	let setup: SecondFactor['setup'];
	if (!first.enrolled) {
		const response = await call('enroll');
		if (!response.ok) throw new Error(`Could not start two-factor setup (${response.status}).`);
		const body: { secret: string; otpauth_uri: string } = await response.json();
		setup = { secret: body.secret, uri: body.otpauth_uri, qrCode: await qrSvgDataUri(body.otpauth_uri) };
	}

	return {
		setup,
		async verify(code) {
			const response = await call('verify', { code });
			if (response.status === 401) throw new Error('That code is not valid.');
			if (!response.ok) throw new Error(`Could not verify the code (${response.status}).`);
			const body: TokenResponse = await response.json();
			const session = { accessToken: body.access_token, email: first.email, expiresAt: Date.now() + body.expires_in * 1000 };
			localStorage.setItem(KEY, JSON.stringify(session));
		},
	};
}

export function devLogout(): void {
	localStorage.removeItem(KEY);
}
