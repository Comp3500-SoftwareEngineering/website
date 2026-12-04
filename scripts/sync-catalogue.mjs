import { createHash } from 'node:crypto';
import { existsSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { catalogueJson } from './catalogue-json.ts';

const api = process.env.PUBLIC_API_URL ?? 'http://localhost:8080';
const response = await fetch(`${api}/v1/products`);
if (!response.ok) throw new Error(`GET ${api}/v1/products failed (${response.status})`);
const body = await response.json();
if (!Array.isArray(body.products) || body.products.length === 0) throw new Error('The API returned no products');

const images = new URL('../public/images/products/', import.meta.url);
const managed = /^upload-([0-9a-f]{64})\.(png|jpg)$/;
const types = { png: 'image/png', jpg: 'image/jpeg' };
const referenced = new Set();
for (const product of [...body.products].sort((a, b) => Number(Boolean(b.imageUploaded)) - Number(Boolean(a.imageUploaded)))) {
	const name = /^\/images\/products\/(upload-[0-9a-f]{64}\.(?:png|jpg))$/.exec(product.image ?? '')?.[1];
	if (product.imageUploaded && !name) throw new Error('Invalid uploaded image in the live catalogue');
	if (name && !referenced.has(name)) {
		const target = new URL(name, images);
		if (product.imageUploaded) {
			const asset = await fetch(`${api.replace(/\/$/, '')}/v1/products/${encodeURIComponent(product.slug)}/image/${name}`, { redirect: 'error' });
			if (!asset.ok || asset.headers.get('Content-Type') !== types[managed.exec(name)[2]]) throw new Error(`Could not download ${name}`);
			const data = Buffer.from(await asset.arrayBuffer());
			if (data.length > 5 * 1024 * 1024 || createHash('sha256').update(data).digest('hex') !== managed.exec(name)[1]) {
				throw new Error(`Image integrity check failed for ${name}`);
			}
			writeFileSync(target, data);
		} else if (!existsSync(target)) {
			throw new Error(`The seeded image ${name} is missing from the storefront assets`);
		}
		referenced.add(name);
	}
	delete product.imageUploaded;
}

writeFileSync(new URL('../src/data/catalogue.json', import.meta.url), `${JSON.stringify(body, null, '\t')}\n`);
const { products } = await import(`../src/data/products.ts?${Date.now()}`);
writeFileSync(new URL('../backend/internal/catalogue/catalogue.json', import.meta.url), catalogueJson());
console.log(`synced ${products.length} products from ${api}`);

for (const name of readdirSync(images)) {
	if (managed.test(name) && !referenced.has(name)) unlinkSync(new URL(name, images));
}
