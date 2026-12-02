import catalogue from '../data/catalogue.json';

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
}

export interface DemoOrder {
	id: string;
	created: string;
	lines: OrderLine[];
	state: OrderState;
}

export interface StockMovement {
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

interface DemoStock {
	product: (typeof catalogue.products)[number];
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

export function createStaffDemo() {
	const inventory = catalogue.products.map<DemoStock>((product) => ({
		product,
		onHand: startingStock.get(product.slug) ?? 0,
		reserved: 0,
		movements: [],
	}));

	function order(id: number, items: [string, number][]): DemoOrder {
		return {
			id: `SO-${id}`,
			created: `2026-12-01T${String(id - 1038).padStart(2, '0')}:00:00+08:00`,
			lines: items.map(([slug, quantity]) => ({ slug, quantity, picked: 0 })),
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
	const stock = (slug: string) => inventory.find((item) => item.product.slug === slug);

	function changeStock(item: DemoStock, movement: Omit<StockMovement, 'actor'>) {
		item.onHand += movement.onHand;
		item.reserved += movement.reserved;
		item.movements.unshift({ ...movement, actor: 'Demo staff' });
	}

	function moveOrder(order: DemoOrder, label: string, onHand: number, reserved: number, date: string) {
		for (const line of order.lines) {
			const item = stock(line.slug);
			if (!item) throw new Error('Unknown demo product');
			changeStock(item, {
				label, date, orderId: order.id,
				onHand: onHand * line.quantity, reserved: reserved * line.quantity,
			});
		}
	}

	function reserve(order: DemoOrder, date = new Date().toISOString()) {
		if (order.state.status !== 'pending') return false;
		if (order.lines.some((line) => shortage(line) > 0)) return false;
		moveOrder(order, 'Reserved for order', 0, 1, date);
		order.state = { status: 'reserved' };
		return true;
	}

	function shortage(line: OrderLine) {
		const item = stock(line.slug);
		return Math.max(0, line.quantity - (item ? item.onHand - item.reserved : 0));
	}

	function pick(order: DemoOrder, line: OrderLine, quantity: number) {
		if (order.state.status !== 'reserved' && order.state.status !== 'picked') return false;
		if (!order.lines.includes(line) || !Number.isSafeInteger(quantity) || quantity < 0 || quantity > line.quantity) return false;
		line.picked = quantity;
		order.state = { status: order.lines.every((item) => item.picked === item.quantity) ? 'picked' : 'reserved' };
		return true;
	}

	function ship(order: DemoOrder, carrier: string, tracking: string, date = new Date().toISOString()) {
		if (order.state.status !== 'picked' || !carrier.trim() || !tracking.trim()) return false;
		moveOrder(order, 'Shipped', -1, -1, date);
		order.state = { status: 'shipped', carrier: carrier.trim(), tracking: tracking.trim(), date };
		return true;
	}

	function cancel(order: DemoOrder) {
		if (order.state.status === 'shipped' || order.state.status === 'cancelled') return false;
		if (order.state.status !== 'pending') moveOrder(order, 'Reservation released', 0, -1, new Date().toISOString());
		order.state = { status: 'cancelled' };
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
			label: note ? `${label} · ${note}` : label,
			date: new Date().toISOString(), onHand: change.delta, reserved: 0,
		});
		return true;
	}

	for (const seededOrder of orders.slice(2)) {
		reserve(seededOrder, '2026-12-01T11:00:00+08:00');
		if (seededOrder.id === 'SO-1046') continue;
		for (const line of seededOrder.lines) pick(seededOrder, line, line.quantity);
		if (seededOrder.id === 'SO-1044') ship(seededOrder, 'SF Express', 'SF-DEMO-1044', '2026-12-01T12:30:00+08:00');
	}

	return { orders, inventory, stock, shortage, reserve, pick, ship, cancel, updateStock };
}

export type StaffDemo = ReturnType<typeof createStaffDemo>;
