import { methodNames, needsSecondFactor } from './mfa';
import { tokenClaims } from './token-claims';

export function hasStaffAccess(token: string | null): boolean {
	const claims = tokenClaims(token);
	const role = claims?.app_metadata?.role;
	if (role !== 'staff' && role !== 'admin') return false;
	return !needsSecondFactor(claims?.aal, methodNames(claims?.amr));
}
