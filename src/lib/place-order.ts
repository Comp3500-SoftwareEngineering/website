import { accessToken } from './auth';
import { formatHkd } from './custom-build';
import { orderApi, orderDetailsHref, OrderRequestError, type OrderSelection } from './order-api';
import { tokenClaims } from './token-claims';

const pendingKeys = new Map<string, string>();

function submissionKey(id: string): string {
	try {
		const saved = sessionStorage.getItem(id);
		if (saved) return saved;
	} catch { /* Some browsers block storage. */ }
	const key = pendingKeys.get(id) ?? crypto.randomUUID();
	pendingKeys.set(id, key);
	try { sessionStorage.setItem(id, key); } catch { /* Keep the in-page retry key. */ }
	return key;
}

function clearSubmission(id: string) {
	pendingKeys.delete(id);
	try { sessionStorage.removeItem(id); } catch { /* Storage may be unavailable. */ }
}

export function mountPlaceOrder(root: HTMLElement, baseUrl: string, getItems: () => OrderSelection[]) {
	const button = root.querySelector<HTMLButtonElement>('#place-order')!;
	const status = root.querySelector<HTMLElement>('#place-order-status')!;
	const signIn = root.querySelector<HTMLAnchorElement>('#place-order-login')!;
	const viewOrder = root.querySelector<HTMLAnchorElement>('#place-order-view')!;
	let busy = false;
	let submitted: string | undefined;
	let admin = false;

	const update = () => {
		const items = getItems();
		button.disabled = admin || busy || !items.length || JSON.stringify(items) === submitted;
	};
	const refresh = () => {
		update();
		void accessToken().then((token) => {
			admin = tokenClaims(token)?.app_metadata?.role === 'admin';
			button.hidden = admin;
			update();
		}, () => {});
	};

	button.addEventListener('click', async () => {
		if (button.disabled) return;
		const items = getItems();
		const selection = JSON.stringify(items);
		signIn.hidden = true;
		viewOrder.hidden = true;
		busy = true;
		update();
		status.textContent = 'Submitting order…';
		let id: string | undefined;
		try {
			const token = await accessToken();
			const user = tokenClaims(token)?.sub;
			if (!token || !user) {
				status.textContent = 'Sign in to place your order.';
				signIn.hidden = false;
				return;
			}
			id = `comp3500.order:${user}:${selection}`;
			const order = await orderApi(baseUrl, token).place(items, submissionKey(id));
			clearSubmission(id);
			submitted = selection;
			status.textContent = `Order ${order.orderId} placed. Total ${formatHkd(order.total)}.`;
			viewOrder.href = orderDetailsHref(order.orderId);
			viewOrder.hidden = false;
		} catch (error) {
			status.textContent = error instanceof OrderRequestError
				? error.message : 'Could not confirm your order. Retry to check the same submission.';
			if (error instanceof OrderRequestError) {
				signIn.hidden = error.status !== 401 && error.status !== 403;
				if (id && (error.status === 409 || error.status === 422)) clearSubmission(id);
			}
		} finally {
			busy = false;
			refresh();
		}
	});
	return refresh;
}
