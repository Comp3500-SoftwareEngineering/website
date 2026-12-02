import type { SecondFactor } from './mfa';

export function runSecondFactor(panel: HTMLElement, factor: SecondFactor, report: (message: string) => void, cancel: () => void | Promise<void>, ended?: AbortSignal): Promise<boolean> {
	const part = <T extends HTMLElement>(selector: string) => panel.querySelector<T>(selector)!;
	const setup = part('#mfa-setup');
	const qr = part<HTMLImageElement>('#mfa-qr');
	const link = part<HTMLAnchorElement>('#mfa-uri');
	const form = part<HTMLFormElement>('#mfa-form');
	const code = part<HTMLInputElement>('#mfa-code');
	const submit = part<HTMLButtonElement>('#mfa-form button[type="submit"]');

	const hasQr = Boolean(factor.setup?.qrCode?.startsWith('data:image/svg+xml'));
	part('#mfa-intro').textContent = !factor.setup
		? 'Enter the 6-digit code from your authenticator app.'
		: `${hasQr ? 'Scan the QR code, or type the key' : 'Type the key'} into an authenticator app, then enter the 6-digit code it shows.`;
	setup.hidden = !factor.setup;
	if (factor.setup) {
		part('#mfa-secret').textContent = factor.setup.secret;
		const qrCode = factor.setup.qrCode;
		qr.hidden = !hasQr;
		if (hasQr && qrCode) qr.src = qrCode;
		link.hidden = !factor.setup.uri.startsWith('otpauth://');
		if (!link.hidden) link.href = factor.setup.uri;
	}
	code.value = '';
	submit.disabled = false;
	panel.hidden = false;
	code.focus();

	return new Promise((resolve) => {
		const listeners = new AbortController();
		const close = (verified: boolean) => {
			listeners.abort();
			panel.hidden = true;
			resolve(verified);
		};
		ended?.addEventListener('abort', () => close(false), { signal: listeners.signal });
		form.addEventListener('submit', async (event) => {
			event.preventDefault();
			submit.disabled = true;
			report('Checking the code…');
			try {
				await factor.verify(code.value.trim());
				report('');
				close(true);
				return;
			} catch (error) {
				report(error instanceof Error ? error.message : 'Could not verify the code.');
				code.select();
			}
			submit.disabled = false;
		}, { signal: listeners.signal });
		part('#mfa-cancel').addEventListener('click', async () => {
			await cancel();
			report('');
			close(false);
		}, { signal: listeners.signal });
	});
}
