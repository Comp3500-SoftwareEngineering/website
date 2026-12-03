interface TokenClaims {
	sub?: string;
	aal?: string;
	amr?: (string | { method: string })[];
	app_metadata?: { role?: unknown };
}

export function tokenClaims(token: string | null | undefined): TokenClaims | null {
	try {
		return JSON.parse(atob(token!.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')));
	} catch {
		return null;
	}
}
