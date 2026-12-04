import { categories, productSlug, type Product, type ProductKind, type ProductMatch } from '../data/products';
import { accessToken } from './auth';
import { formatHkd, parsePrice } from './custom-build';
import { escape, photo } from './staff-markup';

type ListedProduct = Product & { slug: string; imageUploaded?: boolean };
type Specification = Product['specifications'][number];
type Ask = (title: string, copy: string, label: string, apply: () => void) => void;
const signInLink = '<a class="staff-link" data-product-mfa hidden></a>';

const kinds = {
	processors: 'cpu', graphics: 'gpu', motherboards: 'board', memory: 'ram',
	storage: 'storage', power: 'psu', cases: 'case', cooling: 'cooler',
} satisfies Record<typeof categories[number]['id'], ProductKind>;

const categoryOptions = categories.map(({ id, name }) =>
	`<option value="${id}">${name}</option>`).join('');
const categoryNames = new Map<string, string>(categories.map(({ id, name }) => [id, name]));

const compatibilityFields: Partial<Record<ProductKind, string>> = {
	cpu: '<label>Socket<input class="input w-full" name="socket" required maxlength="20"></label><label>Wattage<input class="input w-full" name="wattage" type="number" min="1" max="5000" required></label>',
	gpu: '<label>Wattage<input class="input w-full" name="wattage" type="number" min="1" max="5000" required></label>',
	board: `<label>Socket<input class="input w-full" name="socket" required maxlength="20"></label>
		<label>Memory generation<input class="input w-full" name="memoryGeneration" required maxlength="20"></label>
		<label>Form factor<input class="input w-full" name="formFactor" required maxlength="20"></label>
		<label>M.2 slots<input class="input w-full" name="m2Slots" type="number" min="1" max="10" required></label>`,
	ram: '<label>Memory generation<input class="input w-full" name="memoryGeneration" required maxlength="20"></label>',
	storage: '<label>Storage interface<select class="select w-full" name="storageInterface"><option>M.2</option><option>SATA</option></select></label>',
	psu: '<label>Wattage<input class="input w-full" name="wattage" type="number" min="1" max="5000" required></label>',
	case: '<label>Supported form factors (comma-separated)<input class="input w-full" name="supportedFormFactors" required></label>',
};

function compatibility(form: FormData, kind: ProductKind): ProductMatch | undefined {
	const text = (name: string) => String(form.get(name) ?? '').trim();
	const wattage = () => Number(form.get('wattage'));
	switch (kind) {
		case 'cpu': return { socket: text('socket'), wattage: wattage() };
		case 'gpu':
		case 'psu': return { wattage: wattage() };
		case 'board': return {
			socket: text('socket'), memoryGeneration: text('memoryGeneration'), formFactor: text('formFactor'),
			m2Slots: Number(form.get('m2Slots')),
		};
		case 'ram': return { memoryGeneration: text('memoryGeneration') };
		case 'storage': return { storageInterface: text('storageInterface') };
		case 'case': return { supportedFormFactors: text('supportedFormFactors').split(',').map((value) => value.trim()).filter(Boolean) };
	}
}

function specificationRow([label, value]: Specification = ['', '']) {
	return `<div class="staff-product-spec" data-spec-row>
		<label>Specification name<input class="input w-full" name="specLabel" required maxlength="100" value="${escape(label)}"></label>
		<label>Value<input class="input w-full" name="specValue" required maxlength="100" value="${escape(value)}"></label>
		<button type="button" class="btn staff-button" data-product-action="remove-spec" aria-label="Remove specification">Remove</button>
	</div>`;
}

function productForm(product: ListedProduct | undefined, image: string) {
	return `<button type="button" class="staff-link staff-back" data-product-action="back">Back to products</button>
		<div class="staff-section-heading">
			<div class="staff-product">
				${product?.image ? photo({ ...product, image }) : ''}
				<div><h2 tabindex="-1">${product ? `Edit ${escape(product.name)}` : 'Add product'}</h2>
					${product ? `<p class="staff-muted">${escape(categoryNames.get(product.category) ?? product.category)} · ${escape(product.code)}</p>` : ''}
				</div>
			</div>
		</div>
		<form class="card card-border staff-panel staff-product-editor" data-product-form>
			<fieldset class="staff-stack">
				<section>
					<h3>Product details</h3>
					<div class="staff-facts">
						${product ? '' : `<label class="staff-product-wide">Product name<input class="input w-full" name="name" required maxlength="80"></label>
							<label>Category<select class="select w-full" name="category">${categoryOptions}</select></label>
							<label>Product code<input class="input w-full" name="code" required maxlength="40"></label>`}
						<label>Price (HKD)<input class="input w-full" name="price" type="number" required min="1" max="999999" value="${product ? parsePrice(product.price) : ''}"></label>
						<label>Short specification<input class="input w-full" name="spec" required maxlength="200" value="${escape(product?.spec ?? '')}"></label>
					</div>
					${product ? '' : '<div class="staff-facts" data-compatibility></div>'}
				</section>
				<section class="staff-stack">
					<h3>Product image</h3>
					<div class="staff-image-field">
						<div class="staff-image-box">
							<img class="staff-product-image" data-image-preview alt="${escape(product?.imageAlt || 'Product image preview')}" ${image ? `src="${escape(image)}"` : 'hidden'}>
						</div>
						<div class="staff-image-controls">
							<div class="staff-actions">
								<label class="btn staff-button staff-file">Choose image<input class="sr-only" name="productImage" type="file" accept=".jpg,.jpeg,.png,.webp" aria-describedby="staff-image-hint"></label>
								<button type="button" class="btn staff-button" data-product-action="remove-image" ${image ? '' : 'disabled'}>Remove image</button>
							</div>
							<p class="staff-id" data-image-name></p>
							<p data-image-status role="status"></p>
							<p class="staff-muted" id="staff-image-hint">JPEG, PNG or WebP, up to 5 MiB. Maximum 4096 pixels per side and 8 million pixels total.</p>
						</div>
					</div>
					<label>Alternative text<input class="input w-full" name="imageAlt" maxlength="120" value="${escape(product?.imageAlt ?? '')}"></label>
				</section>
				<section class="staff-product-specs">
					<div class="staff-section-heading">
						<h3>Specifications</h3>
						<button type="button" class="btn staff-button" data-product-action="add-spec">Add specification</button>
					</div>
					<div class="staff-stack" data-specifications>${product?.specifications.map(specificationRow).join('') ?? specificationRow()}</div>
				</section>
				<div class="staff-actions staff-product-save">
					<button type="submit" class="btn staff-button btn-primary">Save product</button>
				</div>
			</fieldset>
			<p class="staff-warning" data-product-error role="alert"></p>
			${signInLink}
		</form>`;
}

function productFromForm(form: HTMLFormElement, existing?: ListedProduct): Product {
	const data = new FormData(form);
	const text = (name: string) => String(data.get(name) ?? '').trim();
	const rows = [...form.querySelectorAll<HTMLElement>('[data-spec-row]')].map((row): Specification => [
		row.querySelector<HTMLInputElement>('[name="specLabel"]')!.value.trim(),
		row.querySelector<HTMLInputElement>('[name="specValue"]')!.value.trim(),
	]);
	const [first, ...rest] = rows;
	if (!first || rows.some(([label, value]) => !label || !value)) throw new Error('Fill in each specification name and value.');
	const specifications: Product['specifications'] = [first, ...rest];
	const price = formatHkd(Number(data.get('price')));
	const spec = text('spec');
	const imageAlt = text('imageAlt');
	if (existing) {
		const { imageUploaded: _uploaded, ...fields } = existing;
		return { ...fields, price, spec, specifications, imageAlt };
	}
	const category = categories.find(({ id }) => id === text('category'));
	if (!category) throw new Error('Choose a product category.');
	const kind = kinds[category.id];
	return { imageAlt, category: category.id, kind, name: text('name'), code: text('code'), price, spec, specifications, match: compatibility(data, kind) };
}

function isListedProduct(value: unknown): value is ListedProduct {
	if (!value || typeof value !== 'object' || !('specifications' in value)) return false;
	const fields = ['slug', 'category', 'name', 'code', 'price', 'spec'] as const;
	return fields.every((field) => typeof Reflect.get(value, field) === 'string') &&
		(!('image' in value) || typeof value.image === 'string') &&
		(!('imageUploaded' in value) || typeof value.imageUploaded === 'boolean') &&
		Array.isArray(value.specifications) && value.specifications.length > 0 &&
		value.specifications.every((row) => Array.isArray(row) && row.length === 2 && row.every((cell) => typeof cell === 'string'));
}

class ProductRequestError extends Error {
	constructor(readonly status: number, message: string) {
		super(message);
	}
}

function productRow(product: ListedProduct, image: string) {
	const name = escape(product.name);
	const category = escape(categoryNames.get(product.category) ?? product.category);
	return `<tr data-product-slug="${escape(product.slug)}">
		<th scope="row"><div class="staff-product">
			${photo({ ...product, image })}
			<div><strong>${name}</strong><span class="staff-id staff-muted">${escape(product.code)}</span>
				<span class="staff-product-mobile-category staff-muted">${category}</span></div>
		</div></th>
		<td class="staff-secondary-column">${category}</td>
		<td class="staff-product-price">${escape(product.price)}</td>
		<td class="staff-product-actions"><div>
			<button type="button" class="btn staff-button" data-product-action="edit" aria-label="Edit ${name}">Edit</button>
			<button type="button" class="btn staff-button staff-link" data-product-action="delete" aria-label="Delete ${name}">Delete</button>
		</div></td>
	</tr>`;
}

export function mountStaffProducts(content: HTMLElement, baseUrl: string, signal: AbortSignal, ask: Ask, focus: boolean) {
	const section = document.createElement('section');
	content.replaceChildren(section);
	const button = (action: string, label: string) =>
		`<button type="button" class="btn staff-button" data-product-action="${action}">${label}</button>`;
	const heading = '<h2 tabindex="-1">Products</h2>';
	let products: ListedProduct[] = [];
	let editing: ListedProduct | undefined;
	let removeImage = false;
	let previewUrl: string | undefined;
	const releasePreview = () => {
		if (previewUrl) URL.revokeObjectURL(previewUrl);
		previewUrl = undefined;
	};
	signal.addEventListener('abort', releasePreview, { once: true });
	const productImage = (item?: ListedProduct) => {
		if (!item?.image) return '';
		if (!item.imageUploaded) return item.image;
		return `${baseUrl.replace(/\/$/, '')}/v1/products/${encodeURIComponent(item.slug)}/image/${encodeURIComponent(item.image.split('/').pop()!)}`;
	};

	const call = async (path: string, init?: RequestInit) => {
		const token = await accessToken();
		if (signal.aborted) throw new Error('The product page is closed.');
		if (!token) throw new ProductRequestError(401, 'Sign in again to manage products.');
		const response = await fetch(baseUrl.replace(/\/$/, '') + path, {
			cache: 'no-store', ...init, headers: { Authorization: `Bearer ${token}`, ...init?.headers },
		});
		if (!response.ok) {
			const body: unknown = await response.json().catch(() => null);
			const message = body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
				? body.message : 'The product service is unavailable. Try again.';
			throw new ProductRequestError(response.status, message);
		}
		return response;
	};

	const showError = (error: unknown) => {
		section.querySelector('[data-product-error]')!.textContent = error instanceof Error ? error.message : 'The action failed. Try again.';
		const link = section.querySelector<HTMLAnchorElement>('[data-product-mfa]');
		if (link && error instanceof ProductRequestError && (error.status === 401 || error.status === 403)) {
			link.href = error.status === 401 ? '/login/' : '/login/?mfa=admin';
			link.textContent = error.status === 401 ? 'Go to sign in' : 'Verify two-factor authentication';
			link.hidden = false;
		}
	};
	const focusHeading = () => section.querySelector('h2')?.focus();

	const load = async (message = '', moveFocus = true) => {
		releasePreview();
		section.innerHTML = `${heading}<p role="status">Loading products…</p>`;
		if (moveFocus) focusHeading();
		try {
			const response = await call('/v1/products', { signal });
			const body: unknown = await response.json();
			if (!body || typeof body !== 'object' || !('products' in body) ||
				!Array.isArray(body.products) || !body.products.every(isListedProduct)) throw new Error('The product service returned an invalid catalogue.');
			if (signal.aborted) return;
			products = body.products;
			section.innerHTML = `<div class="staff-section-heading">
					<div>${heading}<p class="staff-muted">${products.length} ${products.length === 1 ? 'product' : 'products'}</p></div>
					<button type="button" class="btn staff-button btn-primary" data-product-action="add">Add product</button>
				</div>
				<div class="card card-border staff-panel">
					<p class="staff-muted">Storefront changes appear after the catalogue is synced and the site is redeployed.</p>
					<p class="staff-feedback" role="status">${escape(message)}</p>
					<p class="staff-warning" data-product-error role="alert"></p>
					${signInLink}
					<table class="table staff-table staff-stock staff-products-table"><thead><tr><th scope="col">Product</th>
					<th scope="col" class="staff-secondary-column">Category</th>
					<th scope="col" class="staff-product-price">Price</th><th scope="col" class="staff-product-actions">Actions</th></tr></thead>
					<tbody>${products.map((item) => productRow(item, productImage(item))).join('')}</tbody></table>
				</div>`;
		} catch (error) {
			if (signal.aborted) return;
			section.innerHTML = `${heading}<p role="status">${escape(message)}</p>
				<p class="staff-warning" data-product-error role="alert"></p>
				${signInLink} ${button('back', 'Try again')}`;
			showError(error);
		}
		if (moveFocus) focusHeading();
	};

	const showCompatibility = () => {
		const container = section.querySelector('[data-compatibility]');
		const selected = section.querySelector<HTMLSelectElement>('[name="category"]')?.value;
		const category = categories.find(({ id }) => id === selected);
		if (container && category) container.innerHTML = compatibilityFields[kinds[category.id]] ?? '';
	};
	const updateSpecButtons = () => {
		const count = section.querySelectorAll('[data-spec-row]').length;
		section.querySelectorAll<HTMLButtonElement>('[data-product-action="remove-spec"]').forEach((control) => { control.disabled = count === 1; });
		section.querySelector<HTMLButtonElement>('[data-product-action="add-spec"]')!.disabled = count >= 30;
	};
	const edit = (product?: ListedProduct) => {
		releasePreview();
		removeImage = false;
		editing = product;
		section.innerHTML = productForm(product, productImage(product));
		showCompatibility();
		updateSpecButtons();
		focusHeading();
	};

	section.addEventListener('change', (event) => {
		if (event.target instanceof HTMLSelectElement && event.target.name === 'category') showCompatibility();
		if (!(event.target instanceof HTMLInputElement) || event.target.name !== 'productImage') return;
		const file = event.target.files?.[0];
		const preview = section.querySelector<HTMLImageElement>('[data-image-preview]')!;
		const message = section.querySelector('[data-image-status]')!;
		const remove = section.querySelector<HTMLButtonElement>('[data-product-action="remove-image"]')!;
		releasePreview();
		if (file && (!/\.(jpe?g|png|webp)$/i.test(file.name) || file.size > 5 * 1024 * 1024 || file.size === 0)) {
			event.target.value = '';
			message.textContent = 'Choose a non-empty JPEG, PNG or WebP up to 5 MiB.';
		} else if (file) {
			removeImage = false;
			previewUrl = URL.createObjectURL(file);
			message.textContent = 'Image selected. Save the product to upload it.';
		} else {
			message.textContent = '';
		}
		section.querySelector('[data-image-name]')!.textContent = previewUrl ? file!.name : '';
		const source = previewUrl ?? (removeImage ? '' : productImage(editing));
		if (source) preview.src = source;
		else preview.removeAttribute('src');
		preview.hidden = remove.disabled = !source;
	}, { signal });

	section.addEventListener('click', (event) => {
		if (!(event.target instanceof Element)) return;
		const control = event.target.closest<HTMLButtonElement>('[data-product-action]');
		if (!control) return;
		const product = products.find(({ slug }) => slug === control.closest<HTMLElement>('[data-product-slug]')?.dataset.productSlug);
		switch (control.dataset.productAction) {
			case 'add': edit(); break;
			case 'edit': if (product) edit(product); break;
			case 'back': void load(); break;
			case 'remove-image': {
				releasePreview();
				removeImage = true;
				section.querySelector<HTMLInputElement>('[name="productImage"]')!.value = '';
				section.querySelector('[data-image-name]')!.textContent = '';
				const preview = section.querySelector<HTMLImageElement>('[data-image-preview]')!;
				preview.hidden = true;
				preview.removeAttribute('src');
				section.querySelector('[data-image-status]')!.textContent = 'Image will be removed when you save.';
				control.disabled = true;
				break;
			}
			case 'add-spec': {
				const rows = section.querySelector('[data-specifications]')!;
				rows.insertAdjacentHTML('beforeend', specificationRow());
				rows.lastElementChild?.querySelector('input')?.focus();
				updateSpecButtons();
				break;
			}
			case 'remove-spec':
				control.closest('[data-spec-row]')?.remove();
				updateSpecButtons();
				section.querySelector<HTMLButtonElement>('[data-product-action="add-spec"]:enabled')?.focus();
				break;
			case 'delete':
				if (product) ask(`Delete ${product.name}?`, 'This removes the product from the live catalogue. Saved builds using it need to remove the part before they can be saved again.', 'Delete product', () => {
					const controls = section.querySelectorAll<HTMLButtonElement>('button');
					controls.forEach((item) => { item.disabled = true; });
					void call(`/v1/admin/products/${encodeURIComponent(product.slug)}`, { method: 'DELETE' })
						.then(() => { if (!signal.aborted) void load('Product deleted.'); })
						.catch((error) => {
							if (signal.aborted) return;
							showError(error);
							controls.forEach((item) => { item.disabled = false; });
							control.focus();
						});
				});
				break;
		}
	}, { signal });

	section.addEventListener('submit', async (event) => {
		if (!(event.target instanceof HTMLFormElement)) return;
		event.preventDefault();
		const form = event.target;
		const fields = form.querySelector('fieldset')!;
		const back = section.querySelector<HTMLButtonElement>('[data-product-action="back"]')!;
		if (fields.disabled) return;
		form.querySelector('[data-product-error]')!.textContent = '';
		form.querySelector<HTMLAnchorElement>('[data-product-mfa]')!.hidden = true;
		try {
			const product = productFromForm(form, editing);
			const slug = editing?.slug ?? productSlug(product);
			if (!slug) throw new Error('The product name must contain a letter or digit.');
			if (!editing && products.some((item) => item.slug === slug)) throw new Error('A product with this name already exists.');
			const image = form.querySelector<HTMLInputElement>('[name="productImage"]')?.files?.[0];
			if (removeImage) {
				product.image = '';
				product.imageAlt = '';
			}
			const headers: Record<string, string> = { [editing ? 'If-Match' : 'If-None-Match']: '*' };
			if (editing) headers['If-Product-Image'] = editing.image || '-';
			let body: string | FormData = JSON.stringify(product);
			if (image) {
				const upload = new FormData();
				upload.append('product', body);
				upload.append('image', image);
				body = upload;
				form.querySelector('[data-image-status]')!.textContent = 'Uploading image…';
			} else {
				headers['Content-Type'] = 'application/json';
			}
			fields.disabled = true;
			back.disabled = true;
			await call(`/v1/admin/products/${encodeURIComponent(slug)}`, {
				method: 'PUT',
				headers,
				body,
			});
			if (!signal.aborted) await load('Product saved.');
		} catch (error) {
			if (!signal.aborted) {
				const message = form.querySelector('[data-image-status]');
				if (message?.textContent === 'Uploading image…') message.textContent = '';
				showError(error);
			}
		} finally {
			fields.disabled = false;
			back.disabled = false;
		}
	}, { signal });

	void load('', focus);
}
