import catalogue from '../data/catalogue.json';
import type { Product } from '../data/products';
import { matchesSearch, productSearchText } from './catalogue';
import { parsePrice } from './custom-build';

export const orderLabels = {
	pending: 'To reserve',
	reserved: 'To pick',
	picked: 'Ready to ship',
	shipped: 'Shipped',
	cancelled: 'Cancelled',
};

type OrderState =
	| { status: 'pending' | 'reserved' | 'picked' | 'cancelled' }
	| { status: 'shipped'; carrier: string; tracking: string; date: string };

interface OrderLine {
	slug: string;
	quantity: number;
	picked: number;
	unitPrice: number;
}

export interface DemoOrder {
	id: string;
	created: string;
	lines: OrderLine[];
	customer: { name: string; email: string; phone: string; deliveryAddress: string };
	notes: { text: string; date: string }[];
	history: { status: OrderState['status']; date: string }[];
	state: OrderState;
}

export const movementTypes = ['Received', 'Count adjusted', 'Reserved for order', 'Reservation released', 'Shipped'] as const;
type MovementType = typeof movementTypes[number];

export interface StockMovement {
	type: MovementType;
	date: string;
	actor: string;
	label: string;
	onHand: number;
	reserved: number;
	orderId?: string;
}

const startingStock = new Map([
	['amd-ryzen-7-7800x3d', 6],
	['asus-tuf-gaming-geforce-rtx-4070-super', 1],
	['b650-steel-wifi', 4],
	['flare-x5-32-gb', 8],
	['samsung-990-pro-2-tb', 12],
	['rm850e', 5],
]);

type DemoProduct = Product & { slug: string };

interface DemoStock {
	product: DemoProduct;
	onHand: number;
	reserved: number;
	movements: StockMovement[];
}

export type StockAction = 'receive' | 'increase' | 'decrease';
type StockPreview = { error: string } | { onHand: number; available: number; delta: number };

export function previewStockChange(item: Pick<DemoStock, 'onHand' | 'reserved'>, action: StockAction, quantity: number): StockPreview {
	if (!Number.isSafeInteger(quantity) || quantity < 1) {
		return { error: 'Enter a positive whole number.' };
	}

	const delta = action === 'decrease' ? -quantity : quantity;
	const onHand = item.onHand + delta;
	if (!Number.isSafeInteger(onHand)) return { error: 'This quantity is too large.' };
	if (onHand < item.reserved) {
		return { error: `Only ${item.onHand - item.reserved} unreserved units can be removed.` };
	}

	return { onHand, available: onHand - item.reserved, delta };
}

export const orderSorts = [
	['newest', 'Newest first'], ['oldest', 'Oldest first'],
	['total-desc', 'Highest total'], ['total-asc', 'Lowest total'],
	['customer', 'Customer A–Z'],
] as const;

export function orderTotal(order: DemoOrder) {
	return order.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
}

export function filterOrders(orders: DemoOrder[], filters: URLSearchParams) {
	const { q = '', status = '', from = '', to = '', sort = 'newest' } = Object.fromEntries(filters);
	if (from && to && from > to) return [];
	const results = orders.filter((order) => {
		const day = order.created.slice(0, 10);
		return (!status || order.state.status === status) && (!from || day >= from) && (!to || day <= to)
			&& matchesSearch(`${order.id} ${order.customer.name}`, q);
	});
	const newest = (a: DemoOrder, b: DemoOrder) => Date.parse(b.created) - Date.parse(a.created);
	return results.sort((a, b) => {
		if (sort === 'oldest') return newest(b, a);
		if (sort === 'total-desc') return orderTotal(b) - orderTotal(a) || newest(a, b);
		if (sort === 'total-asc') return orderTotal(a) - orderTotal(b) || newest(a, b);
		if (sort === 'customer') return a.customer.name.localeCompare(b.customer.name) || newest(a, b);
		return newest(a, b);
	});
}

export function filterInventory(demo: StaffDemo, filters: URLSearchParams) {
	const { q = '', category = '' } = Object.fromEntries(filters);
	return demo.inventory.filter(({ product }) =>
		(!category || product.category === category) && matchesSearch(productSearchText(product), q));
}

export function staffMovements(demo: StaffDemo, filters: URLSearchParams) {
	const { q = '', type = '' } = Object.fromEntries(filters);
	return demo.inventory.flatMap(({ product, movements }) => movements.map((movement) => ({ product, movement })))
		.filter(({ product, movement }) => (!type || movement.type === type)
			&& matchesSearch(`${product.name} ${product.code} ${movement.label} ${movement.actor} ${movement.orderId ?? ''}`, q))
		.sort((a, b) => Date.parse(b.movement.date) - Date.parse(a.movement.date));
}

const customers = {
	1048: ['Adrian Wong', 'Kowloon Bay', '2026-12-01'],
	1047: ['Natalie Leung', 'Sha Tin', '2026-12-01'],
	1046: ['Marcus Ho', 'Kennedy Town', '2026-11-30'],
	1045: ['Elaine Lau', 'Tsuen Wan', '2026-11-30'],
	1044: ['Oscar Cheng', 'Tseung Kwan O', '2026-11-29'],
} as const;

export function createStaffDemo() {
	const inventory = (catalogue.products as unknown as DemoProduct[]).map<DemoStock>((product) => ({
		product,
		onHand: startingStock.get(product.slug) ?? 0,
		reserved: 0,
		movements: [],
	}));

	const stock = (slug: string) => inventory.find((item) => item.product.slug === slug);

	function order(id: keyof typeof customers, items: [string, number][]): DemoOrder {
		const [name, district, day] = customers[id];
		const created = `${day}T${String(id - 1038).padStart(2, '0')}:00:00+08:00`;
		return {
			id: `SO-${id}`,
			created,
			lines: items.map(([slug, quantity]) => {
				const item = stock(slug);
				if (!item) throw new Error('Unknown demo product');
				return { slug, quantity, picked: 0, unitPrice: parsePrice(item.product.price) };
			}),
			customer: {
				name, email: `${name.toLowerCase().replace(' ', '.')}@example.com`, phone: `+852 0000 ${id}`,
				deliveryAddress: `Unit ${1049 - id}, Example Trade Centre, ${district}, Hong Kong`,
			},
			notes: id === 1048 ? [{ text: 'Include the component boxes with the order.', date: '2026-12-01T10:15:00+08:00' }] : [],
			history: [{ status: 'pending', date: created }],
			state: { status: 'pending' },
		};
	}

	const gpu = 'asus-tuf-gaming-geforce-rtx-4070-super';
	const ram = 'flare-x5-32-gb';
	const ssd = 'samsung-990-pro-2-tb';
	const orders = [
		order(1048, [[ram, 2], [ssd, 1]]),
		order(1047, [[gpu, 2]]),
		order(1046, [['amd-ryzen-7-7800x3d', 1], ['b650-steel-wifi', 1]]),
		order(1045, [[ssd, 1]]),
		order(1044, [['rm850e', 1]]),
	];

	function setOrderState(order: DemoOrder, state: OrderState, date: string) {
		if (order.state.status !== state.status) order.history.push({ status: state.status, date });
		order.state = state;
	}

	function addNote(order: DemoOrder, value: string) {
		const text = value.trim();
		if (order.state.status === 'shipped' || order.state.status === 'cancelled' || !text || text.length > 500) return false;
		order.notes.push({ text, date: new Date().toISOString() });
		return true;
	}

	function changeStock(item: DemoStock, movement: Omit<StockMovement, 'actor'>) {
		item.onHand += movement.onHand;
		item.reserved += movement.reserved;
		item.movements.unshift({ ...movement, actor: 'Demo staff' });
	}

	function moveOrder(order: DemoOrder, label: MovementType, onHand: number, reserved: number, date: string) {
		for (const line of order.lines) {
			const item = stock(line.slug);
			if (!item) throw new Error('Unknown demo product');
			changeStock(item, {
				type: label, label, date, orderId: order.id,
				onHand: onHand * line.quantity, reserved: reserved * line.quantity,
			});
		}
	}

	function reserve(order: DemoOrder, date = new Date().toISOString()) {
		if (order.state.status !== 'pending') return false;
		if (order.lines.some((line) => shortage(line) > 0)) return false;
		moveOrder(order, 'Reserved for order', 0, 1, date);
		setOrderState(order, { status: 'reserved' }, date);
		return true;
	}

	function shortage(line: OrderLine) {
		const item = stock(line.slug);
		return Math.max(0, line.quantity - (item ? item.onHand - item.reserved : 0));
	}

	function pick(order: DemoOrder, line: OrderLine, quantity: number, date = new Date().toISOString()) {
		if (order.state.status !== 'reserved' && order.state.status !== 'picked') return false;
		if (!order.lines.includes(line) || !Number.isSafeInteger(quantity) || quantity < 0 || quantity > line.quantity) return false;
		line.picked = quantity;
		setOrderState(order, { status: order.lines.every((item) => item.picked === item.quantity) ? 'picked' : 'reserved' }, date);
		return true;
	}

	function ship(order: DemoOrder, carrier: string, tracking: string, date = new Date().toISOString()) {
		if (order.state.status !== 'picked' || !carrier.trim() || !tracking.trim()) return false;
		moveOrder(order, 'Shipped', -1, -1, date);
		setOrderState(order, { status: 'shipped', carrier: carrier.trim(), tracking: tracking.trim(), date }, date);
		return true;
	}

	function cancel(order: DemoOrder) {
		if (order.state.status === 'shipped' || order.state.status === 'cancelled') return false;
		const date = new Date().toISOString();
		if (order.state.status !== 'pending') moveOrder(order, 'Reservation released', 0, -1, date);
		setOrderState(order, { status: 'cancelled' }, date);
		return true;
	}

	function updateStock(slug: string, action: StockAction, quantity: number, detail: string) {
		const item = stock(slug);
		const note = detail.trim();
		if (!item || (action !== 'receive' && !note)) return false;
		const change = previewStockChange(item, action, quantity);
		if ('error' in change) return false;

		const label = action === 'receive' ? 'Received' : 'Count adjusted';
		changeStock(item, {
			type: label, label: note ? `${label} · ${note}` : label,
			date: new Date().toISOString(), onHand: change.delta, reserved: 0,
		});
		return true;
	}

	for (const seededOrder of orders.slice(2)) {
		reserve(seededOrder, '2026-12-01T11:00:00+08:00');
		if (seededOrder.id === 'SO-1046') continue;
		for (const line of seededOrder.lines) pick(seededOrder, line, line.quantity, '2026-12-01T11:30:00+08:00');
		if (seededOrder.id === 'SO-1044') ship(seededOrder, 'SF Express', 'SF-DEMO-1044', '2026-12-01T12:30:00+08:00');
	}

	return { orders, inventory, stock, shortage, reserve, pick, ship, cancel, updateStock, addNote };
}

export type StaffDemo = ReturnType<typeof createStaffDemo>;
