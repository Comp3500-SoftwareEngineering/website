import { categories } from '../data/products';
import { formatHkd } from './custom-build';
import { accessToken, apiUrl } from './auth';
import { orderApi, OrderRequestError, type Order } from './order-api';
import {
	createStaffDemo, filterInventory, filterOrders, movementTypes, orderLabels, orderSorts, orderTotal,
	previewStockChange, staffMovements, type DemoOrder, type StaffData, type StaffDemo, type StockAction,
} from './staff-demo';
import { StaffConflict, type StaffStore } from './staff-store';

const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
	.replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const dates = new Intl.DateTimeFormat('en-HK', {
	day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Hong_Kong',
});
const dateText = (date: string) => dates.format(new Date(date));
const movementQuantity = (quantity: number) => quantity > 0 ? `+${quantity}` : String(quantity);
const badge = (order: DemoOrder) => `<span class="staff-badge">${orderLabels[order.state.status]}</span>`;

const stockActions = {
	receive: { label: 'Receive stock', verb: 'Receive' },
	increase: { label: 'Increase count', verb: 'Add' },
	decrease: { label: 'Decrease count', verb: 'Remove' },
} satisfies Record<StockAction, { label: string; verb: string }>;

export function photo(product: { image?: string; name?: string }) {
	if (!product.image) return '<span class="staff-photo" aria-hidden="true"></span>';
	return `<img class="staff-photo" src="${escape(product.image)}" alt="" width="52" height="52" loading="lazy">`;
}

function overview(demo: StaffDemo) {
	const stages = ['pending', 'reserved', 'picked'] as const;
	const shipped = demo.orders.filter((order) => order.state.status === 'shipped').length;
	const cancelled = demo.orders.filter((order) => order.state.status === 'cancelled').length;
	return `<div class="staff-section-heading">
		<h2 tabindex="-1">Overview</h2>
		<p class="staff-muted staff-summary">
			<a class="staff-link" href="#orders">${demo.orders.length} total orders</a> ·
			<a class="staff-link" href="#orders?status=shipped">${shipped} shipped</a> ·
			<a class="staff-link" href="#orders?status=cancelled">${cancelled} cancelled</a>
		</p>
	</div>
		<div class="staff-metrics">${stages.map((stage) => `
			<a class="staff-panel staff-metric" href="#orders?status=${stage}">
				<span>${orderLabels[stage]}</span>
				<strong>${demo.orders.filter((order) => order.state.status === stage).length}</strong>
			</a>`).join('')}</div>
		<section class="staff-panel">
			<div class="staff-section-heading"><h3>Recent orders</h3><a class="staff-link" href="#orders">View all orders</a></div>
			${orderTable(demo.orders.slice(0, 4))}
		</section>`;
}

export function orderTable(orders: DemoOrder[]) {
	if (orders.length === 0) return '<p class="staff-empty" role="status">No orders match your filters. Clear the filters to see all orders.</p>';
	return `<table class="staff-table staff-orders">
		<thead><tr><th scope="col">Order</th><th scope="col">Customer</th><th scope="col" class="staff-secondary-column">Created (HKT)</th><th scope="col" class="staff-secondary-column">Units</th><th scope="col">Status</th></tr></thead>
		<tbody>${orders.map((order) => `
			<tr>
				<th scope="row"><a class="staff-link staff-id" href="#orders/${escape(order.id)}">#${escape(order.id)}</a></th>
				<td>${escape(order.customer.name)}</td>
				<td class="staff-secondary-column"><time datetime="${escape(order.created)}">${dateText(order.created)}</time></td>
				<td class="staff-secondary-column">${order.lines.reduce((sum, line) => sum + line.quantity, 0)}</td>
				<td>${badge(order)}</td>
			</tr>`).join('')}</tbody>
	</table>`;
}

const liveOrderLabels = { pending: 'Pending', cancelled: 'Cancelled', accepted: 'Accepted' } satisfies Record<Order['status'], string>;
const liveOrderDates = new Intl.DateTimeFormat('en-HK', {
	year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Hong_Kong',
});

function liveOrderTable(orders: Order[]) {
  if (!orders.length) return '<p class="staff-empty">No orders have been placed yet.</p>';
  return `<table class="staff-table staff-orders staff-live-orders">
    <thead><tr>
      <th scope="col">Order</th>
      <th scope="col" class="staff-secondary-column">Customer ID</th>
      <th scope="col" class="staff-secondary-column">Created (HKT)</th>
      <th scope="col">Total</th>
      <th scope="col">Status</th>
      <th scope="col">Action</th>
    </tr></thead>
    <tbody>${orders.map((order) => `<tr>
      <th scope="row"><a class="staff-link staff-id" href="#customer-orders/${encodeURIComponent(order.orderId)}" title="${escape(order.orderId)}">${escape(order.orderId)}</a></th>
      <td class="staff-id staff-secondary-column" title="${escape(order.userId)}">${escape(order.userId)}</td>
      <td class="staff-secondary-column"><time datetime="${escape(order.createdAt)}">${liveOrderDates.format(new Date(order.createdAt))}</time></td>
      <td>${formatHkd(order.total)}</td>
      <td><span class="staff-badge">${liveOrderLabels[order.status]}</span></td>
      <td><button class="staff-button" data-action="delete-live-order" data-order-id="${escape(order.orderId)}">Delete</button></td>
    </tr>`).join('')}</tbody>
  </table>`;
}


function liveOrderDetails(order: Order) {
  return `<a class="staff-link staff-back" href="#customer-orders">All customer orders</a>
    <div class="staff-section-heading"><h2 class="staff-id" tabindex="-1">Order ${escape(order.orderId)}</h2><span class="staff-badge">${liveOrderLabels[order.status]}</span></div>
    <p class="staff-muted staff-order-date">Created <time datetime="${escape(order.createdAt)}">${liveOrderDates.format(new Date(order.createdAt))} HKT</time></p>
    <section class="staff-panel">
      <h3>Customer ID</h3><p class="staff-id">${escape(order.userId)}</p>
      <h3>Items</h3>
      <ul class="staff-parts">${order.items.map((item) => `<li>
        <strong>${escape(item.name)}</strong>
        <span>${item.quantity} × ${formatHkd(item.unitPrice)}</span>
      </li>`).join('')}</ul>
      <p class="staff-order-total">Order total <strong>${formatHkd(order.total)}</strong></p>
      ${order.status === 'pending' ? `
        <button type="button" class="staff-button staff-primary" data-action="accept-live-order">Accept order</button>
        <button type="button" class="staff-button" data-action="cancel-live-order">Cancel order</button>
      ` : ''}
      <button type="button" class="staff-button" data-action="delete-live-order" data-order-id="${escape(order.orderId)}">Delete order</button>
    </section>`;
}


function filterOption(value: string, label: string, selected: string) {
	return `<option value="${escape(value)}"${selected === value ? ' selected' : ''}>${escape(label)}</option>`;
}

function orderList(demo: StaffDemo, filters: URLSearchParams) {
	const query = filters.get('q') ?? '';
	const status = filters.get('status') ?? '';
	const from = filters.get('from') ?? '';
	const to = filters.get('to') ?? '';
	const sort = filters.get('sort') ?? 'newest';
	const orders = filterOrders(demo.orders, filters);
	return `<div class="staff-section-heading"><h2 tabindex="-1">Orders</h2><span class="staff-muted">${orders.length} ${orders.length === 1 ? 'order' : 'orders'}</span></div>
		<section class="staff-panel">
			<form class="staff-filters" data-action="filter-orders">
				<label>Order or customer<input name="q" type="search" placeholder="e.g. SO-1048 or Adrian Wong" value="${escape(query)}" maxlength="80"></label>
				<label>Status<select name="status">${filterOption('', 'All statuses', status)}
					${Object.entries(orderLabels).map(([key, label]) => filterOption(key, label, status)).join('')}</select></label>
				<label>Placed from<input name="from" type="date" value="${escape(from)}"></label>
				<label>Placed through<input name="to" type="date" value="${escape(to)}"></label>
				<label>Sort by<select name="sort">${orderSorts.map(([value, label]) => filterOption(value, label, sort)).join('')}</select></label>
				<button class="staff-button staff-primary">Apply filters</button>
				${filters.size ? '<a class="staff-link" href="#orders">Clear filters</a>' : ''}
			</form>
			${from && to && from > to
				? '<p class="staff-warning" role="status">The start date must be on or before the end date.</p>'
				: orderTable(orders)}
		</section>`;
}

function orderDetails(demo: StaffDemo, order: DemoOrder) {
	const state = order.state;
	const canPick = state.status === 'reserved' || state.status === 'picked';
	const closed = state.status === 'shipped' || state.status === 'cancelled';
	const { name, email, phone, deliveryAddress } = order.customer;
	return `<a class="staff-link staff-back" href="#orders">All orders</a>
		<div class="staff-section-heading"><h2 tabindex="-1">Order #${escape(order.id)}</h2>${badge(order)}</div>
		<p class="staff-muted staff-order-date">Created ${dateText(order.created)} HKT</p>
		<div class="staff-detail">
			<div class="staff-stack">
				<section class="staff-panel">
					<h3>Customer and delivery</h3>
					<dl class="staff-facts">
						<div><dt>Customer</dt><dd>${escape(name)}</dd></div>
						<div><dt>Email</dt><dd>${escape(email)}</dd></div>
						<div><dt>Phone</dt><dd>${escape(phone)}</dd></div>
						<div><dt>Delivery address</dt><dd>${escape(deliveryAddress)}</dd></div>
					</dl>
				</section>
				<section class="staff-panel">
					<div class="staff-section-heading"><h3>Parts</h3>
						${canPick ? `<span class="staff-muted">${order.lines.filter((line) => line.picked === line.quantity).length} of ${order.lines.length} lines picked</span>` : ''}
					</div>
					<ul class="staff-parts">${order.lines.map((line, index) => {
						const item = demo.stock(line.slug);
						const missing = state.status === 'pending' ? demo.shortage(line) : 0;
						const product = item?.product;
						return `<li class="staff-part">
							${product ? photo(product) : ''}
							<div><strong>${escape(product?.name ?? line.slug)}</strong>
								<div class="staff-muted">${line.quantity} required · ${formatHkd(line.unitPrice)} each${canPick ? ` · ${line.picked} of ${line.quantity} picked` : ''}</div>
								${missing ? `<div class="staff-warning">Short by ${missing} ${missing === 1 ? 'unit' : 'units'}</div>` : ''}
							</div>
							${canPick ? `<form class="staff-pick" data-action="pick" data-index="${index}">
								<label>Picked<input type="number" name="quantity" min="0" max="${line.quantity}" value="${line.picked}" required aria-label="Picked quantity for ${escape(product?.name ?? line.slug)}"></label>
								<button class="staff-button" aria-label="Save picked quantity for ${escape(product?.name ?? line.slug)}">Save</button>
							</form>` : ''}
						</li>`;
					}).join('')}</ul>
					<p class="staff-order-total">Order total <strong>${formatHkd(orderTotal(order))}</strong></p>
				</section>
				<section class="staff-panel">
					<h3>Internal notes</h3>
					${order.notes.length ? `<ul class="staff-movements">${order.notes.slice().reverse().map((note) =>
						`<li><div><div class="staff-muted">Demo staff · ${dateText(note.date)} HKT</div>${escape(note.text)}</div></li>`).join('')}</ul>`
						: '<p class="staff-empty">No internal notes yet.</p>'}
					${closed ? '' : `<form class="staff-form" data-action="add-note">
						<label>Add internal note<textarea name="note" rows="3" maxlength="500" required></textarea></label>
						<button class="staff-button">Save note</button>
						<p class="staff-warning" role="alert"></p>
					</form>`}
				</section>
			</div>
			<div class="staff-stack">
				<section class="staff-panel staff-fulfilment">
					<h3>Fulfilment</h3>
					${state.status === 'pending' ? `<p>Reserve stock for all the parts on this order.</p>
						<button type="button" class="staff-button staff-primary" data-action="reserve">Reserve stock</button>` : ''}
					${state.status === 'reserved' ? '<p>Record the picked quantity for each part to unlock shipping.</p>' : ''}
					${state.status === 'picked' ? `<form class="staff-form" data-action="ship">
						<label>Carrier<input name="carrier" required maxlength="60" placeholder="e.g. SF Express"></label>
						<label>Tracking number<input name="tracking" required maxlength="80" placeholder="Enter tracking number"></label>
						<button class="staff-button staff-primary">Mark as shipped</button>
					</form>` : ''}
					${state.status === 'shipped' ? `<dl class="staff-shipment">
						<dt>Carrier</dt><dd>${escape(state.carrier)}</dd>
						<dt>Tracking number</dt><dd class="staff-id">${escape(state.tracking)}</dd>
						<dt>Shipped (HKT)</dt><dd>${dateText(state.date)}</dd>
					</dl>` : ''}
					${closed ? '<p class="staff-muted">This order is closed and read-only.</p>' : ''}
					<p id="staff-error" class="staff-warning" role="alert"></p>
					${closed ? '' : '<button type="button" class="staff-button" data-action="cancel">Cancel order</button>'}
				</section>
				<section class="staff-panel">
					<h3>Status history</h3>
					<ol class="staff-movements">${order.history.slice().reverse().map(({ status, date }) => `
						<li><strong>${orderLabels[status]}</strong><time class="staff-muted" datetime="${escape(date)}">${dateText(date)} HKT</time></li>
					`).join('')}</ol>
				</section>
			</div>
		</div>`;
}

function inventoryList(demo: StaffDemo, filters: URLSearchParams) {
	const query = filters.get('q') ?? '';
	const category = filters.get('category') ?? '';
	const items = filterInventory(demo, filters);
	const includedCategories = categories.filter((entry) => demo.inventory.some(({ product }) => product.category === entry.id));
	return `<div class="staff-section-heading"><h2 tabindex="-1">Inventory</h2><span class="staff-muted">${items.length} ${items.length === 1 ? 'part' : 'parts'}</span></div>
		<section class="staff-panel">
			<form class="staff-filters" data-action="filter-inventory">
				<label>Search parts<input type="search" name="q" placeholder="Search by model or code" value="${escape(query)}" maxlength="80"></label>
				<label>Category<select name="category">${filterOption('', 'All categories', category)}
					${includedCategories.map((entry) => filterOption(entry.id, entry.name, category)).join('')}</select></label>
				<button class="staff-button staff-primary">Apply filters</button>
				${query || category ? '<a class="staff-link" href="#inventory">Clear filters</a>' : ''}
			</form>
			${items.length ? `<table class="staff-table staff-stock">
				<thead><tr><th scope="col">Part</th><th scope="col">On hand</th><th scope="col">Reserved</th><th scope="col">Available</th></tr></thead>
				<tbody>${items.map(({ product, onHand, reserved }) => `
					<tr><th scope="row"><a class="staff-product staff-link" href="#inventory/${escape(product.slug)}">
						${photo(product)}<span>${escape(product.name)}</span></a></th>
						<td>${onHand}</td><td>${reserved}</td><td><strong>${onHand - reserved}</strong></td>
					</tr>`).join('')}</tbody></table>` : '<p class="staff-empty">No parts match your filters.</p>'}
		</section>`;
}

function inventoryDetails(item: StaffDemo['inventory'][number]) {
	return `<a class="staff-link staff-back" href="#inventory">All inventory</a>
		<div class="staff-product staff-inventory-title">${photo(item.product)}<h2 tabindex="-1">${escape(item.product.name)}</h2></div>
		<dl class="staff-metrics">
			<div class="staff-panel staff-metric"><dt>On hand</dt><dd>${item.onHand}</dd></div>
			<div class="staff-panel staff-metric"><dt>Reserved</dt><dd>${item.reserved}</dd></div>
			<div class="staff-panel staff-metric"><dt>Available</dt><dd>${item.onHand - item.reserved}</dd></div>
		</dl>
		<div class="staff-detail staff-inventory-detail">
			<section class="staff-panel">
				<h3>Update stock</h3>
				<form class="staff-form" data-action="update-stock">
					<label>Action<select id="stock-action" name="kind">
						${Object.entries(stockActions).map(([value, { label }]) => `<option value="${value}">${label}</option>`).join('')}
					</select></label>
					<label>Quantity<input type="number" id="stock-quantity" name="quantity" min="1" step="1" required aria-describedby="stock-preview"></label>
					<label><span data-stock-detail-label>Delivery note (optional)</span>
						<input name="detail" maxlength="100" placeholder="e.g. DN-1048"></label>
					<output class="staff-stock-preview" id="stock-preview" for="stock-action stock-quantity">Enter a quantity to preview the change.</output>
					<button type="submit" class="staff-button staff-primary" disabled>Receive stock</button>
				</form>
				<p id="staff-error" class="staff-warning" role="alert"></p>
			</section>
			<section class="staff-panel">
				<h3>Stock movements</h3>
				${item.movements.length ? `<ul class="staff-movements">${item.movements.map((movement) => `
					<li>
						<div><strong>${escape(movement.label)}</strong>
							<div class="staff-muted">${dateText(movement.date)} HKT · ${escape(movement.actor)}${movement.orderId ? ` · <a class="staff-link" href="#orders/${escape(movement.orderId)}">#${escape(movement.orderId)}</a>` : ''}</div>
						</div>
						<div class="staff-delta">On hand ${movementQuantity(movement.onHand)}<br>Reserved ${movementQuantity(movement.reserved)}</div>
					</li>`).join('')}</ul>` : '<p class="staff-empty">No movements recorded for this part.</p>'}
			</section>
		</div>`;
}

function movementList(demo: StaffDemo, filters: URLSearchParams) {
	const query = filters.get('q') ?? '';
	const type = filters.get('type') ?? '';
	const rows = staffMovements(demo, filters);
	return `<div class="staff-section-heading"><h2 tabindex="-1">Stock movements</h2>
		<span class="staff-muted">${rows.length} ${rows.length === 1 ? 'movement' : 'movements'}</span></div>
		<section class="staff-panel">
			<form class="staff-filters" data-action="filter-movements">
				<label>Part, order or staff<input type="search" name="q" value="${escape(query)}" maxlength="80"></label>
				<label>Movement type<select name="type">${filterOption('', 'All types', type)}
					${movementTypes.map((value) => filterOption(value, value, type)).join('')}</select></label>
				<button class="staff-button staff-primary">Apply filters</button>
				${query || type ? '<a class="staff-link" href="#movements">Clear filters</a>' : ''}
			</form>
			${rows.length ? `<div class="staff-table-scroll" role="region" aria-label="Stock movements" tabindex="0">
				<table class="staff-table staff-movement-table">
					<thead><tr><th scope="col">Part</th><th scope="col">Movement</th><th scope="col">On hand</th><th scope="col">Reserved</th><th scope="col">Order</th></tr></thead>
					<tbody>${rows.map(({ product, movement }) => `<tr>
						<th scope="row"><a class="staff-product" href="#inventory/${escape(product.slug)}">
							${photo(product)}<span><span class="staff-link">${escape(product.name)}</span>
								<span class="staff-muted staff-id">${escape(product.code)}</span></span>
						</a></th>
						<td>${escape(movement.label)}<div class="staff-muted">${dateText(movement.date)} HKT · ${escape(movement.actor)}</div></td>
						<td class="staff-delta">${movementQuantity(movement.onHand)}</td><td class="staff-delta">${movementQuantity(movement.reserved)}</td>
						<td>${movement.orderId ? `<a class="staff-link staff-id" href="#orders/${escape(movement.orderId)}">#${escape(movement.orderId)}</a>` : '—'}</td>
					</tr>`).join('')}</tbody>
				</table>
			</div>` : '<p class="staff-empty" role="status">No stock movements match your filters.</p>'}
		</section>`;
}

function stockFormValues(form: HTMLFormElement): { action: StockAction; quantity: number; detail: string } | undefined {
	const fields = new FormData(form);
	const action = fields.get('kind');
	if (action !== 'receive' && action !== 'increase' && action !== 'decrease') return;
	const quantity = form.querySelector<HTMLInputElement>('[name="quantity"]')?.valueAsNumber ?? NaN;
	const detail = String(fields.get('detail') ?? '').trim();
	return { action, quantity, detail };
}

function refreshStockForm(form: HTMLFormElement, item: StaffDemo['inventory'][number]) {
	const values = stockFormValues(form);
	const quantityInput = form.querySelector<HTMLInputElement>('[name="quantity"]');
	const detailInput = form.querySelector<HTMLInputElement>('[name="detail"]');
	const detailLabel = form.querySelector('[data-stock-detail-label]');
	const preview = form.querySelector('output');
	const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
	if (!values || !quantityInput || !detailInput || !detailLabel || !preview || !submit) return;

	const { action, quantity } = values;
	const receiving = action === 'receive';
	detailLabel.textContent = receiving ? 'Delivery note (optional)' : 'Reason (required)';
	const requiresReason = !receiving;
	if (detailInput.required !== requiresReason) detailInput.value = '';
	detailInput.required = requiresReason;
	detailInput.placeholder = receiving ? 'e.g. DN-1048' : 'e.g. Stocktake or damaged item';

	const change = previewStockChange(item, action, quantity);
	const hasQuantity = quantityInput.value !== '' || quantityInput.validity.badInput;
	const invalid = 'error' in change;
	preview.classList.toggle('staff-warning', hasQuantity && invalid);
	submit.disabled = invalid || (requiresReason && !detailInput.value.trim());
	const { label, verb } = stockActions[action];
	if (invalid) {
		preview.textContent = hasQuantity ? change.error : 'Enter a quantity to preview the change.';
		submit.textContent = label;
		return;
	}

	preview.textContent = `On hand ${item.onHand} → ${change.onHand} · Available ${item.onHand - item.reserved} → ${change.available}`;
	submit.textContent = `${verb} ${quantity} ${quantity === 1 ? 'unit' : 'units'}`;
}

function currentRoute() {
	const [path, query] = location.hash.slice(1).split('?');
	const [section, id] = path.split('/');
	const isCustomerOrder = section === 'customer-orders' || (section === 'orders' && /^ORD-[a-f0-9]{32}$/.test(id ?? ''));
	return {
		section: isCustomerOrder ? 'customer-orders' : section === 'orders' || section === 'inventory' || section === 'movements' ? section : 'overview',
		id,
		filters: new URLSearchParams(query),
	};
}

export function mountStaffPortal(navigate: (href: string) => Promise<void>, store: StaffStore, data: StaffData) {
	const root = document.querySelector<HTMLElement>('#staff-demo');
	const content = root?.querySelector<HTMLElement>('#staff-content');
	const nav = root?.querySelector<HTMLElement>('.staff-nav');
	const reset = root?.querySelector<HTMLElement>('#staff-reset');
	const announcement = root?.querySelector('#staff-announcement');
	const dialog = root?.querySelector<HTMLDialogElement>('#staff-confirm');
	const confirmTitle = dialog?.querySelector('#staff-confirm-title');
	const confirmCopy = dialog?.querySelector('#staff-confirm-copy');
	const confirmSubmit = dialog?.querySelector('#staff-confirm-submit');
	if (!root || !content || !nav || !reset || !announcement || !dialog || !confirmTitle || !confirmCopy || !confirmSubmit) return;

	let demo = createStaffDemo(data);
	let saving = Promise.resolve();
	let unsaved = 0;
	let liveRequest: AbortController | undefined;
	let liveOrder: Order | undefined;
	const listeners = new AbortController();
	let confirmation: { hash: string; apply: () => void } | undefined;
	window.addEventListener('beforeunload', (event) => {
		if (unsaved) event.preventDefault();
	}, { signal: listeners.signal });
	document.addEventListener('astro:before-swap', () => {
		if (dialog.open) dialog.close();
		liveRequest?.abort();
		listeners.abort();
	}, { once: true });

	const ask = (title: string, copy: string, label: string, apply: () => void) => {
		if (confirmation || dialog.open) return;
		confirmTitle.textContent = title;
		confirmCopy.textContent = copy;
		confirmSubmit.textContent = label;
		dialog.returnValue = '';
		confirmation = { hash: location.hash, apply };
		dialog.showModal();
	};

	dialog.addEventListener('close', () => {
		const action = confirmation;
		confirmation = undefined;
		if (dialog.returnValue === 'apply' && action?.hash === location.hash) action.apply();
	}, { signal: listeners.signal });

	const showLiveOrders = async (baseUrl: string, id: string | undefined, focus: boolean, pending: AbortSignal) => {
		const heading = 'Customer orders';
		content.innerHTML = `<h2 tabindex="-1">${heading}</h2><p role="status">Loading orders…</p>`;
		if (focus) content.querySelector<HTMLElement>('h2')?.focus();
		let token: string | null = null;
		try {
			token = await accessToken();
			if (pending.aborted) return;
			if (!token) throw new OrderRequestError(401, 'Sign in to view orders.');
			const { orders } = await orderApi(baseUrl, token).listForAdmin(pending);
			if (pending.aborted) return;
			liveOrder = id ? orders.find((order) => order.orderId === id) : undefined;
			if (id) {
				content.innerHTML = liveOrder ? liveOrderDetails(liveOrder)
					: '<h2 tabindex="-1">Order not found</h2><a class="staff-link" href="#customer-orders">All customer orders</a>';
			} else {
				content.innerHTML = `<div class="staff-section-heading"><h2 tabindex="-1">${heading}</h2>
					<button type="button" class="staff-button" data-action="refresh-live-orders">Refresh orders</button></div>
					<section class="staff-panel">${liveOrderTable(orders)}</section>`;
			}
		} catch (error) {
			if (pending.aborted) return;
			const signIn = error instanceof OrderRequestError && error.status === 401;
			const action = signIn ? '<a class="staff-link" href="/login/">Go to sign in</a>'
				: '<button type="button" class="staff-button" data-action="refresh-live-orders">Try again</button>';
			const message = error instanceof OrderRequestError ? error.message : 'Could not load orders.';
			content.innerHTML = `<h2 tabindex="-1">${heading}</h2><p role="status">${escape(message)}</p>${action}`;
		}
		if (focus) content.querySelector<HTMLElement>('h2')?.focus();
	};

	const render = (focus = true) => {
		const { section, id, filters } = currentRoute();
		for (const link of nav.querySelectorAll('a')) {
			if (link.hash === `#${section}`) link.setAttribute('aria-current', 'location');
			else link.removeAttribute('aria-current');
		}
		liveRequest?.abort();
		liveOrder = undefined;
		if (apiUrl && section === 'customer-orders') {
			liveRequest = new AbortController();
			void showLiveOrders(apiUrl, id, focus, liveRequest.signal);
			return;
		}
		if (!id && section === 'orders') content.innerHTML = orderList(demo, filters);
		else if (!id && section === 'inventory') content.innerHTML = inventoryList(demo, filters);
		else if (section === 'movements') content.innerHTML = movementList(demo, filters);
		else if (id && section === 'orders') {
			const order = demo.orders.find((item) => item.id === id);
			content.innerHTML = order ? orderDetails(demo, order) : '<h2 tabindex="-1">Order not found</h2><a class="staff-link" href="#orders">All orders</a>';
		} else if (id && section === 'inventory') {
			const item = demo.stock(id);
			content.innerHTML = item ? inventoryDetails(item) : '<h2 tabindex="-1">Part not found</h2><a class="staff-link" href="#inventory">All inventory</a>';
		} else content.innerHTML = overview(demo);
		if (focus) content.querySelector<HTMLElement>('h2[tabindex]')?.focus();
	};

	const sync = (work: () => Promise<void>) => {
		unsaved++;
		root.dataset.saving = 'true';
		saving = saving.then(async () => {
			try {
				await work();
			} catch (error) {
				const reason = error instanceof StaffConflict ? 'Someone else saved first' : 'Could not save';
				try {
					demo = createStaffDemo(await store.load());
					if (dialog.open) dialog.close();
					render(false);
					announcement.textContent = `${reason}. Your last change was not saved, and the latest data is shown.`;
				} catch {
					announcement.textContent = `${reason}, and the latest data could not be loaded. Reload the page.`;
				}
			} finally {
				if (--unsaved === 0) delete root.dataset.saving;
			}
		});
	};

	const finish = (message: string, success: boolean, focusSelector?: string, errorSelector = '#staff-error') => {
		if (!success) {
			announcement.textContent = '';
			const error = content.querySelector(errorSelector);
			if (error) error.textContent = message;
			return;
		}
		render(!focusSelector);
		content.querySelector<HTMLElement>(focusSelector ?? 'h2')?.focus();
		announcement.textContent = message;
		sync(() => store.save(demo.snapshot()));
	};

	const show = () => {
		if (dialog.open) dialog.close();
		announcement.textContent = '';
		render();
	};
	const go = async (hash: string) => {
		if (location.hash !== hash) await navigate(hash);
		show();
	};

	const activeOrder = () => {
		const { section, id } = currentRoute();
		return section === 'orders' ? demo.orders.find((order) => order.id === id) : undefined;
	};

	document.querySelector('.skip-link')?.addEventListener('click', (event) => {
		event.preventDefault();
		content.querySelector<HTMLElement>('h2[tabindex]')?.focus();
	}, { signal: listeners.signal });
	window.addEventListener('hashchange', show, { signal: listeners.signal });
	root.addEventListener('click', (event) => {
		if (!(event.target instanceof Element)) return;
		const link = event.target.closest<HTMLAnchorElement>('a[href^="#"]');
		if (link && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
			event.preventDefault();
			void go(link.hash);
			return;
		}
		const button = event.target.closest<HTMLButtonElement>('button');
		if (button?.dataset.action === 'refresh-live-orders') {
			render();
			return;
		}
		if (apiUrl && button?.dataset.action === 'cancel-live-order' && liveOrder) {
			const { orderId } = liveOrder;
			const signal = liveRequest!.signal;
			const baseUrl = apiUrl;
			ask(`Cancel ${orderId}?`, 'This marks the order as cancelled.', 'Cancel order', () => {
				button.disabled = true;
				void (async () => {
					try {
						const token = await accessToken();
						if (!token) throw new OrderRequestError(401, 'Sign in again to cancel the order.');
						await orderApi(baseUrl, token).cancel(orderId, signal);
						if (signal.aborted) return;
						announcement.textContent = 'Order cancelled.';
						render();
					} catch (error) {
						if (signal.aborted) return;
						announcement.textContent = error instanceof OrderRequestError ? error.message : 'Could not confirm cancellation. Try again.';
						button.disabled = false;
						button.focus();
					}
				})();
			});
			return;
		}
		if (apiUrl && button?.dataset.action === 'accept-live-order' && liveOrder) {
            const { orderId } = liveOrder;
            const signal = liveRequest!.signal;
            const baseUrl = apiUrl;
            ask(`Accept ${orderId}?`, 'This marks the order as accepted.', 'Accept order', () => {
                button.disabled = true;
                void (async () => {
                    try {
                        const token = await accessToken();
                        if (!token) throw new OrderRequestError(401, 'Sign in again to accept the order.');
                        await orderApi(baseUrl, token).accept(orderId, signal);
                        if (signal.aborted) return;
                        announcement.textContent = 'Order accepted.';
                        render();
                    } catch (error) {
                        if (signal.aborted) return;
                        announcement.textContent = error instanceof OrderRequestError ? error.message : 'Could not confirm acceptance. Try again.';
                        button.disabled = false;
                        button.focus();
                    }
                })();
            });
            return;
        }
        if (apiUrl && button?.dataset.action === 'delete-live-order') {
            const orderId = button.dataset.orderId;
            if (!orderId) return;
            const signal = liveRequest!.signal;
            const baseUrl = apiUrl;
            ask(`Delete ${orderId}?`, 'This will permanently remove this customer order.', 'Delete order', () => {
                button.disabled = true;
                void (async () => {
                    try {
                        const token = await accessToken();
                        if (!token) throw new OrderRequestError(401, 'Sign in again to delete the order.');
                        const res = await fetch(`${baseUrl}/v1/admin/orders/${encodeURIComponent(orderId)}`, {
                          method: 'DELETE',
                          headers: {
                            'Authorization': `Bearer ${token}`,
                            'Content-Type': 'application/json'
                         },
                          signal
                        });
                        if (!res.ok) {
                          const text = await res.text();
                          throw new OrderRequestError(res.status, text || 'Delete failed');
                        }
                        if (signal.aborted) return;
                        announcement.textContent = 'Order deleted.';
                        render();
                      } catch (error) {
                        if (signal.aborted) return;
                        announcement.textContent = error instanceof OrderRequestError ? error.message : 'Could not delete order. Try again.';
                        button.disabled = false;
                        button.focus();
                      }
                    })();
                });
            return;
        }

		if (button?.id === 'staff-reset') {
			ask('Reset the sample data?', 'This replaces the saved orders and stock for everyone with the sample.', 'Reset', () => {
				sync(async () => {
					demo = createStaffDemo(await store.reset());
					render();
					announcement.textContent = 'Sample data restored.';
				});
			});
			return;
		}
		const order = activeOrder();
		if (!order) return;
		if (button?.dataset.action === 'reserve') {
			const shortage = 'Unable to reserve this order. Check the quantities in the parts list.';
			if (order.lines.some((line) => demo.shortage(line) > 0)) {
				finish(shortage, false);
				return;
			}
			ask(`Reserve stock for ${order.id}?`, 'Hold the required units for this demo order.', 'Reserve stock', () => {
				const reserved = demo.reserve(order);
				finish(reserved ? 'Stock reserved.' : shortage, reserved);
			});
		} else if (button?.dataset.action === 'cancel') {
			ask(`Cancel ${order.id}?`, 'This closes the demo order and releases any reserved stock.', 'Cancel order', () => {
				const cancelled = demo.cancel(order);
				finish(cancelled ? 'Order cancelled.' : 'This order can no longer be cancelled.', cancelled);
			});
		}
	}, { signal: listeners.signal });

	root.addEventListener('input', (event) => {
		if (!(event.target instanceof Element)) return;
		const form = event.target.closest<HTMLFormElement>('form[data-action="update-stock"]');
		if (!form) return;
		const { id } = currentRoute();
		const item = id ? demo.stock(id) : undefined;
		if (item) refreshStockForm(form, item);
	}, { signal: listeners.signal });

	root.addEventListener('submit', (event) => {
		const form = event.target;
		if (!(form instanceof HTMLFormElement) || !form.dataset.action) return;
		event.preventDefault();
		const action = form.dataset.action;
		const fields = new FormData(form);
		const value = (name: string) => String(fields.get(name) ?? '').trim();
		if (action === 'filter-orders' || action === 'filter-inventory' || action === 'filter-movements') {
			const filters = new URLSearchParams();
			for (const key of fields.keys()) {
				const term = value(key);
				if (term && !(key === 'sort' && term === 'newest')) filters.set(key, term);
			}
			const target = '#' + action.slice('filter-'.length) + (filters.size ? '?' + filters : '');
			void go(target);
			return;
		}
		if (action === 'update-stock') {
			const { section, id } = currentRoute();
			const values = stockFormValues(form);
			if (section !== 'inventory' || !id || !values) return;
			const item = demo.stock(id);
			if (!item) return;
			const change = previewStockChange(item, values.action, values.quantity);
			if ('error' in change || (values.action !== 'receive' && !values.detail)) {
				finish('Check the quantity and reason before saving.', false);
				return;
			}
			const { label, verb } = stockActions[values.action];
			ask(`${label}?`, `${verb} ${values.quantity} for ${item.product.name}. The demo on-hand count will be ${change.onHand}.`, 'Update stock', () => {
				const changed = demo.updateStock(id, values.action, values.quantity, values.detail);
				finish(changed ? 'Stock updated.' : 'Check the quantity and reason before saving.', changed);
			});
			return;
		}
		const order = activeOrder();
		if (!order) return;
		if (action === 'pick') {
			const index = Number(form.dataset.index);
			const line = order.lines[index];
			const picked = Boolean(line && value('quantity') && demo.pick(order, line, Number(value('quantity'))));
			const selector = order.state.status === 'picked' ? '[name="carrier"]' : `[data-index="${index}"] input`;
			finish(picked ? 'Picked quantity saved.' : 'Enter a whole number up to the quantity required.', picked, selector);
		} else if (action === 'add-note') {
			const saved = demo.addNote(order, value('note'));
			finish(saved ? 'Internal note saved.' : 'Enter a note of up to 500 characters on an open order.',
				saved, '[name="note"]', '[data-action="add-note"] [role="alert"]');
		} else if (action === 'ship') {
			const carrier = value('carrier');
			const tracking = value('tracking');
			ask(`Ship ${order.id}?`, 'This closes the demo order and deducts its picked stock.', 'Mark as shipped', () => {
				const shipped = demo.ship(order, carrier, tracking);
				finish(shipped ? 'Order marked as shipped.' : 'Enter a carrier and tracking number after picking every part.', shipped);
			});
		}
	}, { signal: listeners.signal });

	nav.hidden = false;
	reset.hidden = false;
	render(false);
}
