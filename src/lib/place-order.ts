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

    async function checkAdmin() {
        const token = await accessToken();
        const claims = tokenClaims(token);
        const role = claims?.app_metadata?.role;
        const isAdmin = role === "admin" || role === "orderAdmin";
        button.hidden = isAdmin;
        return isAdmin;
    }

    const refresh = async () => {
        const items = getItems();
        const isAdmin = await checkAdmin();
        button.disabled = busy || !items.length || JSON.stringify(items) === submitted || isAdmin;
    };

    button.addEventListener('click', async () => {
        if (button.disabled) return;
        const items = getItems();
        const selection = JSON.stringify(items);
        signIn.hidden = true;
        viewOrder.hidden = true;
        busy = true;
        await refresh();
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
            if (error instanceof OrderRequestError) {
                status.textContent = error.message;
                signIn.hidden = error.status !== 401 && error.status !== 403;
                if (id && (error.status === 409 || error.status === 422)) clearSubmission(id);
            } else {
                status.textContent = "Could not confirm your order. Retry to check the same submission.";
            }
        } finally {
            busy = false;
            await refresh();
        }
    });
    refresh();
    return refresh;
}
