import { categories, products, productSlug } from '../data/products';
import type { Product, ProductKind } from '../data/products';

export const STORAGE_KEY = 'comp3500.custom-build.v1';
export const MAX_QUANTITY = 9;
export const MAX_NAME_LENGTH = 24;

export type SlotId = (typeof categories)[number]['id'];
export interface Slot { id: SlotId; name: string; kind: ProductKind }
export interface BuildPart { slug: string; quantity: number }
export type BuildParts = Partial<Record<SlotId, BuildPart>>;
export interface Build { id: string; name: string; parts: BuildParts }
export interface BuildState { activeId: string; builds: Build[] }

export const slots: Slot[] = categories.map((category) => ({
	id: category.id,
	name: category.name,
	kind: products.find((product) => product.category === category.id)!.kind,
}));

export function slotParts(slot: SlotId): Product[] {
	return products.filter((product) => product.category === slot);
}

export function findPart(slot: SlotId, slug: string): Product | undefined {
	const product = partsBySlug.get(slug);
	return product?.category === slot ? product : undefined;
}

// The catalogue is static for the lifetime of this module; rebuild the index on page load.
const partsBySlug = new Map(products.map((product) => [productSlug(product), product]));

export function parsePrice(price: string): number {
	const digits = price.replace(/[^\d]/g, '');
	return digits ? Number(digits) : 0;
}

export function formatHkd(amount: number): string {
	return `HK$ ${amount.toLocaleString('en-US')}`;
}

export function clampQuantity(value: number): number {
	if (!Number.isFinite(value)) return 1;
	return Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(value)));
}

function defaultName(builds: readonly Build[]): string {
	let number = 1;
	while (builds.some((build) => build.name === `Build ${number}`)) number += 1;
	return `Build ${number}`;
}

function nextId(builds: readonly Build[]): string {
	const highest = builds.reduce((max, build) => Math.max(max, Number(build.id) || 0), 0);
	let number = Number.isSafeInteger(highest + 1) ? highest + 1 : 1;
	while (builds.some((build) => build.id === String(number))) number += 1;
	return String(number);
}

function cutName(name: string): string {
	return Array.from(name.trim()).slice(0, MAX_NAME_LENGTH).join('').trimEnd();
}

export function initialState(): BuildState {
	return { activeId: '1', builds: [{ id: '1', name: 'Build 1', parts: {} }] };
}

export function activeBuild(state: BuildState): Build {
	return state.builds.find((build) => build.id === state.activeId) ?? state.builds[0];
}

function withActive(state: BuildState, update: (build: Build) => Build): BuildState {
	const current = activeBuild(state);
	return {
		activeId: current.id,
		builds: state.builds.map((build) => (build.id === current.id ? update(build) : build)),
	};
}

export function choosePart(state: BuildState, slot: SlotId, slug: string): BuildState {
	if (!findPart(slot, slug)) return state;
	const current = activeBuild(state).parts[slot];
	if (current?.slug === slug) return state;
	return withActive(state, (build) => ({ ...build, parts: { ...build.parts, [slot]: { slug, quantity: 1 } } }));
}

export function setQuantity(state: BuildState, slot: SlotId, quantity: number): BuildState {
	const current = activeBuild(state).parts[slot];
	if (!current) return state;
	return withActive(state, (build) => ({
		...build,
		parts: { ...build.parts, [slot]: { slug: current.slug, quantity: clampQuantity(quantity) } },
	}));
}

export function removePart(state: BuildState, slot: SlotId): BuildState {
	if (!activeBuild(state).parts[slot]) return state;
	return withActive(state, (build) => {
		const parts = { ...build.parts };
		delete parts[slot];
		return { ...build, parts };
	});
}

export function addBuild(state: BuildState): BuildState {
	const id = nextId(state.builds);
	return { activeId: id, builds: [...state.builds, { id, name: defaultName(state.builds), parts: {} }] };
}

export function renameBuild(state: BuildState, name: string): BuildState {
	const trimmed = cutName(name);
	if (!trimmed) return state;
	return withActive(state, (build) => ({ ...build, name: trimmed }));
}

export function switchBuild(state: BuildState, id: string): BuildState {
	if (!state.builds.some((build) => build.id === id)) return state;
	return { ...state, activeId: id };
}

export function deleteBuild(state: BuildState): BuildState {
	const current = activeBuild(state);
	if (state.builds.length === 1) return initialState();
	const index = state.builds.indexOf(current);
	const builds = state.builds.filter((build) => build.id !== current.id);
	return { activeId: builds[Math.max(0, index - 1)].id, builds };
}

export function selectedCount(build: Build): number {
	return slots.filter((slot) => build.parts[slot.id] && findPart(slot.id, build.parts[slot.id]!.slug)).length;
}

export function lineTotal(slot: SlotId, part: BuildPart): number {
	const product = findPart(slot, part.slug);
	return product ? parsePrice(product.price) * part.quantity : 0;
}

export function buildTotal(build: Build): number {
	return slots.reduce((total, slot) => {
		const part = build.parts[slot.id];
		return total + (part ? lineTotal(slot.id, part) : 0);
	}, 0);
}

function sameParts(left: BuildParts, right: BuildParts): boolean {
	return slots.every((slot) => left[slot.id]?.slug === right[slot.id]?.slug && left[slot.id]?.quantity === right[slot.id]?.quantity);
}

export function encodeShare(build: Build): string {
	const query = new URLSearchParams();
	for (const slot of slots) {
		const part = build.parts[slot.id];
		if (!part || !findPart(slot.id, part.slug)) continue;
		query.set(slot.id, part.quantity > 1 ? `${part.slug}*${part.quantity}` : part.slug);
	}
	return query.toString();
}

export function decodeShare(search: string): BuildParts | undefined {
	const query = new URLSearchParams(search);
	const parts: BuildParts = {};
	for (const slot of slots) {
		const raw = query.get(slot.id);
		if (!raw) continue;
		const [slug, quantity] = raw.split('*');
		if (!findPart(slot.id, slug)) continue;
		parts[slot.id] = { slug, quantity: quantity === undefined ? 1 : clampQuantity(Number(quantity)) };
	}
	return Object.keys(parts).length ? parts : undefined;
}

export function restoreShared(state: BuildState, parts: BuildParts): BuildState {
	const same = state.builds.find((build) => sameParts(build.parts, parts));
	if (same) return { ...state, activeId: same.id };
	if (selectedCount(activeBuild(state)) === 0) return withActive(state, (build) => ({ ...build, parts }));
	const id = nextId(state.builds);
	return { activeId: id, builds: [...state.builds, { id, name: defaultName(state.builds), parts }] };
}

export function serialize(state: BuildState): string {
	return JSON.stringify(state);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function deserialize(raw: string | null | undefined): BuildState {
	if (typeof raw !== 'string') return initialState();
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return initialState();
	}
	if (!isRecord(parsed) || !Array.isArray(parsed.builds) || parsed.builds.length === 0) return initialState();

	const builds: Build[] = [];
	const seen = new Set<string>();
	for (const item of parsed.builds) {
		if (!isRecord(item) || typeof item.id !== 'string' || item.id === '' || seen.has(item.id)) continue;
		seen.add(item.id);
		const parts: BuildParts = {};
		if (isRecord(item.parts)) {
			for (const slot of slots) {
				const part = item.parts[slot.id];
				if (!isRecord(part) || typeof part.slug !== 'string' || !findPart(slot.id, part.slug)) continue;
				const quantity = typeof part.quantity === 'number' || typeof part.quantity === 'string' ? Number(part.quantity) : 1;
				parts[slot.id] = { slug: part.slug, quantity: clampQuantity(quantity) };
			}
		}
		const name = typeof item.name === 'string' && cutName(item.name) ? cutName(item.name) : defaultName(builds);
		builds.push({ id: item.id, name, parts });
	}
	if (!builds.length) return initialState();
	const activeId = typeof parsed.activeId === 'string' && builds.some((build) => build.id === parsed.activeId)
		? parsed.activeId
		: builds[0].id;
	return { activeId, builds };
}
