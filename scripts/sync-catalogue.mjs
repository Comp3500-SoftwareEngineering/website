import { writeFileSync } from 'node:fs';
import { catalogueJson } from './catalogue-json.ts';

const api = process.env.PUBLIC_API_URL ?? 'http://localhost:8080';
const response = await fetch(`${api}/v1/products`);
if (!response.ok) throw new Error(`GET ${api}/v1/products failed (${response.status})`);
const body = await response.json();
if (!Array.isArray(body.products) || body.products.length === 0) throw new Error('The API returned no products');

writeFileSync(new URL('../src/data/catalogue.json', import.meta.url), `${JSON.stringify(body, null, '\t')}\n`);
const { products } = await import(`../src/data/products.ts?${Date.now()}`);
writeFileSync(new URL('../backend/internal/catalogue/catalogue.json', import.meta.url), catalogueJson());
console.log(`synced ${products.length} products from ${api}`);
