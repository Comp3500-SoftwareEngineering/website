import { methodNames, needsSecondFactor } from './mfa';

const DEV_KEY = 'comp3500.dev-session';
const SUPABASE_KEY = /^sb-.+-auth-token$/;

export function signInChanged({ key, oldValue, newValue }: Pick<StorageEvent, 'key' | 'oldValue' | 'newValue'>): boolean {
	if (key !== DEV_KEY && !SUPABASE_KEY.test(key ?? '')) return false;
	const who = key === DEV_KEY ? devUser : supabaseUser;
	return who(oldValue) !== who(newValue);
}

function devUser(value: string | null): string | null {
	try {
		return JSON.parse(value ?? 'null')?.email ?? null;
	} catch {
		return null;
	}
}

function supabaseUser(value: string | null): string | null {
	try {
		const session = JSON.parse(value ?? 'null');
		const payload = session.access_token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
		const claims = JSON.parse(atob(payload));
		return needsSecondFactor(claims.aal, methodNames(claims.amr)) ? null : session.user.id;
	} catch {
		return null;
	}
}
