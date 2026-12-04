import { apiUrl } from './auth';
import { tokenClaims } from './token-claims';

export function bindClearBuilds(
	button: HTMLButtonElement,
	status: HTMLElement,
	displayedToken: string,
	email: string | undefined,
	currentToken: () => string | undefined | Promise<string | undefined>,
) {
	const account = tokenClaims(displayedToken)?.sub;
	if (!apiUrl || !account) {
		button.hidden = true;
		return;
	}
	button.hidden = false;
	button.onclick = async () => {
		const target = email ?? 'this account';
		if (!window.confirm(`Clear all synced builds for ${target}? This cannot be undone. Copies saved in your browsers may remain.`)) return;
		button.disabled = true;
		try {
			const token = await currentToken();
			if (!token || tokenClaims(token)?.sub !== account) {
				status.textContent = 'The signed-in account changed. Reload and try again.';
				return;
			}
			status.textContent = 'Clearing synced builds…';
			const response = await fetch(`${apiUrl}/v1/me`, {
				method: 'DELETE',
				headers: { Authorization: `Bearer ${token}` },
			});
			if (response.status !== 204) throw new Error('Clear failed');
			status.textContent = 'All synced builds have been cleared.';
		} catch {
			status.textContent = 'Could not clear synced builds. Check that you are signed in and try again.';
		} finally {
			button.disabled = false;
		}
	};
}
