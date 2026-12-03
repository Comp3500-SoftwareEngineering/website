export const apiUrl: string | undefined = import.meta.env.PUBLIC_API_URL || undefined;
export const devIssuerUrl: string | undefined = import.meta.env.PUBLIC_DEV_ISSUER_URL || undefined;
const supabaseConfigured = Boolean(import.meta.env.PUBLIC_SUPABASE_URL && import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY);

export async function accessToken(): Promise<string | null> {
	if (devIssuerUrl) {
		const { devSession } = await import('./dev-auth');
		const session = devSession();
		if (session) return session.accessToken;
	}
	if (!supabaseConfigured) return null;
	const { getSupabase } = await import('./supabase');
	const { data } = await getSupabase().auth.getSession();
	return data.session?.access_token ?? null;
}
