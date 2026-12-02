import { categories } from '../data/products';
import type { Product } from '../data/products';

function normalizeSearch(value: string) {
	return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export function productSearchText(product: Product) {
	const category = categories.find((item) => item.id === product.category)?.name ?? '';
	return `${product.name} ${product.code} ${product.spec} ${(product.searchBrands ?? []).join(' ')} ${category}`;
}

export function matchesSearch(text: string, query: string) {
	const searchable = normalizeSearch(text);
	return query.trim().split(/\s+/).every((term) => searchable.includes(normalizeSearch(term)));
}

export function searchProductsModal(productList: readonly Product[], query: string) {
	if (!query.trim()) return [];
	return productList.filter((product) => matchesSearch(productSearchText(product), query));
}
