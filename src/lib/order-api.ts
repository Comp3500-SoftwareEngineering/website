export interface OrderSelection {
	slug: string;
	quantity: number;
}

export interface Order {
	orderId: string;
	userId: string;
	items: (OrderSelection & { name: string; unitPrice: number })[];
	total: number;
	status: 'pending' | 'cancelled' | 'accepted';
	createdAt: string;
}

export class OrderRequestError extends Error {
	constructor(readonly status: number, message: string) {
		super(message);
	}
}

export function orderApi(baseUrl: string, token: string) {
	const call = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
		const response = await fetch(baseUrl.replace(/\/$/, '') + path, {
			...init,
			headers: { Authorization: `Bearer ${token}`, ...init.headers },
			cache: 'no-store',
		});
		if (!response.ok) {
			const body = await response.json().catch(() => null);
			throw new OrderRequestError(response.status, body?.message ?? 'The order service is unavailable. Try again.');
		}
		return response.json();
	};

	return {
		place: (items: OrderSelection[], key: string) => call<Order>('/v1/orders', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
			body: JSON.stringify({ items }),
		}),
		listForAdmin: (signal: AbortSignal) => call<{ orders: Order[] }>('/v1/admin/orders', { signal }),
		cancel: (id: string, signal: AbortSignal) => call<Order>(`/v1/admin/orders/${encodeURIComponent(id)}/status`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ status: 'cancelled' }),
			signal,
		}),
		accept: (id: string, signal: AbortSignal) => call<Order>(`/v1/admin/orders/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'accepted' }),
        signal,
    }),
	};
}
