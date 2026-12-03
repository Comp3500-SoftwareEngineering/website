import { methodNames, needsSecondFactor } from './mfa';
import { tokenClaims } from './token-claims';

export const apiUrl: string | undefined = import.meta.env.PUBLIC_API_URL || undefined;
export const devIssuerUrl: string | undefined = import.meta.env.PUBLIC_DEV_ISSUER_URL || undefined;
const supabaseConfigured = Boolean(import.meta.env.PUBLIC_SUPABASE_URL && import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY);

export type BuildAccount = { id: string; token: string };

export async function buildAccount(): Promise<BuildAccount | null> {
	if (devIssuerUrl) {
		const { devSession } = await import('./dev-auth');
		const session = devSession();
		if (session) return { id: `dev:${session.email}`, token: session.accessToken };
	}
	if (!supabaseConfigured) return null;
	const { getSupabase } = await import('./supabase');
	const { data } = await getSupabase().auth.getSession();
	const session = data.session;
	if (!session) return null;
	const claims = tokenClaims(session.access_token);
	if (!claims || needsSecondFactor(claims.aal, methodNames(claims.amr))) return null;
	return { id: `supabase:${session.user.id}`, token: session.access_token };
}

export async function accessToken(): Promise<string | null> {
	return (await buildAccount())?.token ?? null;
}
