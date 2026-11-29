import type { Product } from '../data/products';
import { matchesSearch, productSearchText } from './catalogue';
import { parsePrice } from './custom-build';

export type MatchMode = 'all' | 'any';
export type SortOrder = 'default' | 'price-asc' | 'price-desc';
export interface PartFilter { query: string; chips: readonly string[]; mode: MatchMode; sort: SortOrder }

export function partChips(product: Product): string[] {
	const chips: string[] = [];
	const seen = new Set<string>();
	const push = (value: string) => {
		const label = value.trim();
		const key = label.toLowerCase();
		if (!key || seen.has(key)) return;
		seen.add(key);
		chips.push(label);
	};
	const split = product.code.indexOf(' / ');
	if (split !== -1) push(product.code.slice(split + 3));
	for (const section of product.spec.split(' · ')) push(section);
	return chips;
}

export function slotChips(parts: readonly Product[]): string[] {
	const counts = new Map<string, { label: string; count: number; order: number }>();
	let order = 0;
	for (const product of parts) {
		for (const chip of partChips(product)) {
			const key = chip.toLowerCase();
			const existing = counts.get(key);
			if (existing) existing.count += 1;
			else counts.set(key, { label: chip, count: 1, order: order++ });
		}
	}
	return [...counts.values()]
		.filter((chip) => chip.count < parts.length)
		.sort((left, right) => right.count - left.count || left.order - right.order)
		.map((chip) => chip.label);
}

export function filterParts(parts: readonly Product[], filter: PartFilter): Product[] {
	const wanted = filter.chips.map((chip) => chip.toLowerCase());
	const query = filter.query.trim();
	const kept = parts.filter((product) => {
		if (query && !matchesSearch(productSearchText(product), query)) return false;
		if (!wanted.length) return true;
		const own = partChips(product).map((chip) => chip.toLowerCase());
		return filter.mode === 'all' ? wanted.every((chip) => own.includes(chip)) : wanted.some((chip) => own.includes(chip));
	});
	if (filter.sort === 'default') return kept;
	const direction = filter.sort === 'price-asc' ? 1 : -1;
	return kept.sort((left, right) => direction * (parsePrice(left.price) - parsePrice(right.price)));
}
