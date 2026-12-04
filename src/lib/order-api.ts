export interface OrderSelection {
	slug: string;
	quantity: number;
}

const statusLabels = { pending: 'Pending', cancelled: 'Cancelled', accepted: 'Accepted' };

export function orderStatusLabel(status: string) {
	return Object.hasOwn(statusLabels, status) ? statusLabels[status as keyof typeof statusLabels] : 'Unknown';
}

export interface Order {
	orderId: string;
	userId: string;
	items: (OrderSelection & { name: string; unitPrice: number })[];
	total: number;
	status: keyof typeof statusLabels | (string & {});
	createdAt: string;
}

export class OrderRequestError extends Error {
	constructor(readonly status: number, message: string) {
		super(message);
	}
}

export function orderDetailsHref(id: string) {
	return `/orders/?id=${encodeURIComponent(id)}`;
}

const orderId = /^ORD-[a-f0-9]{32}$/;

function isOrderItem(value: unknown): value is Order['items'][number] {
	return typeof value === 'object' && value !== null
		&& 'slug' in value && typeof value.slug === 'string'
		&& 'name' in value && typeof value.name === 'string'
		&& 'quantity' in value && Number.isSafeInteger(value.quantity)
		&& 'unitPrice' in value && Number.isSafeInteger(value.unitPrice);
}

function isOrder(value: unknown): value is Order {
	return typeof value === 'object' && value !== null
		&& 'orderId' in value && typeof value.orderId === 'string' && orderId.test(value.orderId)
		&& 'userId' in value && typeof value.userId === 'string'
		&& 'createdAt' in value && typeof value.createdAt === 'string' && Number.isFinite(Date.parse(value.createdAt))
		&& 'status' in value && typeof value.status === 'string'
		&& 'total' in value && Number.isSafeInteger(value.total)
		&& 'items' in value && Array.isArray(value.items) && value.items.every(isOrderItem);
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
		return response.status === 204 ? undefined as T : response.json();
	};

	return {
		place: (items: OrderSelection[], key: string) => call<Order>('/v1/orders', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
			body: JSON.stringify({ items }),
		}),
		listMine: async (signal: AbortSignal) => {
			const value = await call<unknown>('/v1/orders', { signal });
			if (typeof value !== 'object' || value === null || !('orders' in value)
				|| !Array.isArray(value.orders) || !value.orders.every(isOrder)) {
				throw new Error('Invalid order list');
			}
			return value.orders;
		},
		getMine: async (id: string, signal: AbortSignal) => {
			if (!orderId.test(id)) throw new OrderRequestError(404, 'Order not found');
			const value = await call<unknown>(`/v1/orders/${encodeURIComponent(id)}`, { signal });
			if (!isOrder(value) || value.orderId !== id) throw new Error('Invalid order details');
			return value;
		},
		listForAdmin: (signal: AbortSignal) => call<{ orders: Order[] }>('/v1/admin/orders', { signal }),
		setStatus: (id: string, status: 'accepted' | 'cancelled', signal: AbortSignal) => call<Order>(`/v1/admin/orders/${encodeURIComponent(id)}/status`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ status }),
			signal,
		}),
		remove: (id: string, signal: AbortSignal) => call<void>(`/v1/admin/orders/${encodeURIComponent(id)}`, { method: 'DELETE', signal }),
	};
}
