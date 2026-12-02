import { categories } from '../data/products';
import { createStaffDemo, orderLabels, previewStockChange, type DemoOrder, type StaffDemo, type StockAction } from './staff-demo';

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

function photo(product: StaffDemo['inventory'][number]['product']) {
	return `<img class="staff-photo" src="${escape(product.image)}" alt="" width="52" height="52" loading="lazy">`;
}

function overview(demo: StaffDemo) {
	const stages = ['pending', 'reserved', 'picked'] as const;
	return `<h2 tabindex="-1">Overview</h2>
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

function orderTable(orders: DemoOrder[]) {
	if (orders.length === 0) return '<p class="staff-empty">No orders match your filters.</p>';
	return `<table class="staff-table staff-orders">
		<thead><tr><th scope="col">Order</th><th scope="col">Created (HKT)</th><th scope="col">Units</th><th scope="col">Status</th></tr></thead>
		<tbody>${orders.map((order) => `
			<tr>
				<th scope="row"><a class="staff-link staff-id" href="#orders/${escape(order.id)}">#${escape(order.id)}</a></th>
				<td class="staff-secondary-column"><time datetime="${escape(order.created)}">${dateText(order.created)}</time></td>
				<td class="staff-secondary-column">${order.lines.reduce((sum, line) => sum + line.quantity, 0)}</td>
				<td>${badge(order)}</td>
			</tr>`).join('')}</tbody>
	</table>`;
}

function filterOption(value: string, label: string, selected: string) {
	return `<option value="${escape(value)}"${selected === value ? ' selected' : ''}>${escape(label)}</option>`;
}

function orderList(demo: StaffDemo, filters: URLSearchParams) {
	const query = filters.get('q') ?? '';
	const status = filters.get('status') ?? '';
	const orders = demo.orders.filter((order) =>
		(!status || order.state.status === status)
		&& order.id.toLowerCase().includes(query.trim().replace(/^#/, '').toLowerCase()));
	return `<div class="staff-section-heading"><h2 tabindex="-1">Orders</h2><span class="staff-muted">${orders.length} ${orders.length === 1 ? 'order' : 'orders'}</span></div>
		<section class="staff-panel">
			<form class="staff-filters" data-action="filter-orders">
				<label>Order number<input name="q" type="search" placeholder="e.g. SO-1048" value="${escape(query)}" maxlength="40"></label>
				<label>Status<select name="status">${filterOption('', 'All statuses', status)}
					${Object.entries(orderLabels).map(([key, label]) => filterOption(key, label, status)).join('')}</select></label>
				<button class="staff-button staff-primary">Apply filters</button>
				${query || status ? '<a class="staff-link" href="#orders">Clear filters</a>' : ''}
			</form>
			${orderTable(orders)}
		</section>`;
}

function orderDetails(demo: StaffDemo, order: DemoOrder) {
	const state = order.state;
	const canPick = state.status === 'reserved' || state.status === 'picked';
	return `<a class="staff-link staff-back" href="#orders">All orders</a>
		<div class="staff-section-heading"><h2 tabindex="-1">Order #${escape(order.id)}</h2>${badge(order)}</div>
		<p class="staff-muted staff-order-date">Created ${dateText(order.created)} HKT</p>
		<div class="staff-detail">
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
							<div class="staff-muted">${line.quantity} required${canPick ? ` · ${line.picked} of ${line.quantity} picked` : ''}</div>
							${missing ? `<div class="staff-warning">Short by ${missing} ${missing === 1 ? 'unit' : 'units'}</div>` : ''}
						</div>
						${canPick ? `<form class="staff-pick" data-action="pick" data-index="${index}">
							<label>Picked<input type="number" name="quantity" min="0" max="${line.quantity}" value="${line.picked}" required aria-label="Picked quantity for ${escape(product?.name ?? line.slug)}"></label>
							<button class="staff-button" aria-label="Save picked quantity for ${escape(product?.name ?? line.slug)}">Save</button>
						</form>` : ''}
					</li>`;
				}).join('')}</ul>
			</section>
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
				${state.status === 'cancelled' ? '<p>This order is closed.</p>' : ''}
				<p id="staff-error" class="staff-warning" role="alert"></p>
				${state.status !== 'shipped' && state.status !== 'cancelled' ? `<details class="staff-cancel">
					<summary>Cancel order</summary><p>Any reserved stock will become available again.</p>
					<button type="button" class="staff-button" data-action="cancel">Confirm cancellation</button>
				</details>` : ''}
			</section>
		</div>`;
}

function inventoryList(demo: StaffDemo, filters: URLSearchParams) {
	const query = filters.get('q') ?? '';
	const category = filters.get('category') ?? '';
	const items = demo.inventory.filter(({ product }) =>
		(!category || product.category === category)
		&& `${product.name} ${product.code}`.toLowerCase().includes(query.trim().toLowerCase()));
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
	return {
		section: section === 'orders' || section === 'inventory' ? section : 'overview',
		id,
		filters: new URLSearchParams(query),
	};
}

export function mountStaffPortal() {
	const root = document.querySelector<HTMLElement>('#staff-demo');
	const content = root?.querySelector<HTMLElement>('#staff-content');
	const nav = root?.querySelector<HTMLElement>('.staff-nav');
	const exit = root?.querySelector<HTMLElement>('#staff-sign-out');
	const announcement = root?.querySelector('#staff-announcement');
	if (!root || !content || !nav || !exit || !announcement) return;

	const entry = content.innerHTML;
	let demo = createStaffDemo();
	let role: 'staff' | 'customer' | 'guest' = 'guest';
	const listeners = new AbortController();
	document.addEventListener('astro:before-swap', () => listeners.abort(), { once: true });

	const render = (focus = true) => {
		nav.hidden = role !== 'staff';
		exit.hidden = role !== 'staff';
		if (role === 'guest') {
			content.innerHTML = entry;
		} else if (role === 'customer') {
			content.innerHTML = `<section class="staff-panel staff-access">
				<h2 tabindex="-1">Staff access required</h2><p>This demo customer role cannot access staff tools.</p>
				<div class="staff-actions"><button type="button" class="staff-button" data-role="guest">Choose a demo role</button>
					<a class="staff-link" href="/">Return to store</a></div>
			</section>`;
		} else {
			const { section, id, filters } = currentRoute();
			for (const link of nav.querySelectorAll('a')) {
				if (link.hash === `#${section}`) link.setAttribute('aria-current', 'location');
				else link.removeAttribute('aria-current');
			}
			if (!id && section === 'orders') content.innerHTML = orderList(demo, filters);
			else if (!id && section === 'inventory') content.innerHTML = inventoryList(demo, filters);
			else if (id && section === 'orders') {
				const order = demo.orders.find((item) => item.id === id);
				content.innerHTML = order ? orderDetails(demo, order) : '<h2 tabindex="-1">Order not found</h2><a class="staff-link" href="#orders">All orders</a>';
			} else if (id && section === 'inventory') {
				const item = demo.stock(id);
				content.innerHTML = item ? inventoryDetails(item) : '<h2 tabindex="-1">Part not found</h2><a class="staff-link" href="#inventory">All inventory</a>';
			} else content.innerHTML = overview(demo);
		}
		if (focus) content.querySelector<HTMLElement>('h2[tabindex], [data-role="staff"]')?.focus();
	};

	const finish = (message: string, success: boolean, focusSelector?: string) => {
		if (!success) {
			const error = content.querySelector('#staff-error');
			if (error) error.textContent = message;
			return;
		}
		render(!focusSelector);
		content.querySelector<HTMLElement>(focusSelector ?? 'h2')?.focus();
		announcement.textContent = message;
	};

	const activeOrder = () => {
		const { section, id } = currentRoute();
		return section === 'orders' ? demo.orders.find((order) => order.id === id) : undefined;
	};

	document.querySelector('.skip-link')?.addEventListener('click', (event) => {
		event.preventDefault();
		content.querySelector<HTMLElement>('h2[tabindex], [data-role="staff"], [data-role="guest"]')?.focus();
	}, { signal: listeners.signal });
	window.addEventListener('hashchange', () => render(), { signal: listeners.signal });
	root.addEventListener('click', (event) => {
		if (!(event.target instanceof Element)) return;
		const link = event.target.closest<HTMLAnchorElement>('a[href^="#"]');
		if (link && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
			// The storefront router updates the URL without a hashchange for these links.
			event.preventDefault();
			if (location.hash !== link.hash) location.hash = link.hash;
			else render();
			return;
		}
		const button = event.target.closest<HTMLButtonElement>('button');
		const nextRole = button?.dataset.role;
		if (nextRole === 'staff' || nextRole === 'customer' || nextRole === 'guest') {
			if (role === 'staff' && nextRole === 'guest') {
				demo = createStaffDemo();
				history.replaceState(history.state, '', location.pathname);
			}
			role = nextRole;
			announcement.textContent = '';
			render();
			return;
		}
		if (role !== 'staff') return;
		const order = activeOrder();
		if (!order) return;
		if (button?.dataset.action === 'reserve') {
			const reserved = demo.reserve(order);
			finish(reserved ? 'Stock reserved.' : 'Unable to reserve this order. Check the quantities in the parts list.', reserved);
		} else if (button?.dataset.action === 'cancel' && demo.cancel(order)) {
			finish('Order cancelled.', true);
		}
	}, { signal: listeners.signal });

	root.addEventListener('input', (event) => {
		if (role !== 'staff' || !(event.target instanceof Element)) return;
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
		if (role !== 'staff') return;
		const action = form.dataset.action;
		const fields = new FormData(form);
		const value = (name: string) => String(fields.get(name) ?? '').trim();
		if (action === 'filter-orders' || action === 'filter-inventory') {
			const filters = new URLSearchParams();
			for (const key of fields.keys()) {
				if (value(key)) filters.set(key, value(key));
			}
			const target = '#' + action.slice('filter-'.length) + (filters.size ? '?' + filters : '');
			if (location.hash !== target) location.hash = target;
			else render();
			return;
		}
		if (action === 'update-stock') {
			const { section, id } = currentRoute();
			const values = stockFormValues(form);
			if (section !== 'inventory' || !id || !values) return;
			const changed = demo.updateStock(id, values.action, values.quantity, values.detail);
			finish(changed ? 'Stock updated.' : 'Check the quantity and reason before saving.', changed);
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
		} else if (action === 'ship') {
			const shipped = demo.ship(order, value('carrier'), value('tracking'));
			finish(shipped ? 'Order marked as shipped.' : 'Enter a carrier and tracking number after picking every part.', shipped);
		}
	}, { signal: listeners.signal });
}
