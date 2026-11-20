import { productSlug, type Product, type ProductMatch } from '../data/products';
import { choosePart, findPart, slots, type Build, type SlotId } from './custom-build';

export type MatchRuleId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7';

export interface MatchWarning {
	ruleId: MatchRuleId;
	severity: 'error' | 'note';
	message: string;
	slotIds: SlotId[];
}

export interface MatchResult {
	status: 'compatible' | 'needs_attention' | 'incomplete';
	warnings: MatchWarning[];
}

export interface MatchFacts extends ProductMatch {
	name: string;
	quantity?: number;
}

const HEADROOM_WATTS = 400;
const REQUIRED_SLOTS = ['processors', 'motherboards', 'memory', 'storage', 'power', 'cases'] as const;
const SINGLE_UNIT_SLOTS = ['processors', 'motherboards', 'power', 'cases', 'cooling'] as const;

function selectedFacts(build: Build): Partial<Record<SlotId, MatchFacts>> {
	const facts: Partial<Record<SlotId, MatchFacts>> = {};
	for (const slot of slots) {
		const part = build.parts[slot.id];
		const product = part ? findPart(slot.id, part.slug) : undefined;
		if (product && part) facts[slot.id] = { ...product.match, name: product.name, quantity: part.quantity };
	}
	return facts;
}

function warning(ruleId: MatchRuleId, severity: 'error' | 'note', message: string, slotIds: SlotId[]): MatchWarning {
	return { ruleId, severity, message, slotIds };
}

/**
 * Estimated draw is catalogue wattage times quantity for the CPU and GPU
 * (the watt figure already printed on each product, not a turbo boost).
 * A power supply passes when its wattage is at least that draw plus 400 W.
 */
export function evaluateFacts(parts: Partial<Record<SlotId, MatchFacts>>): MatchResult {
	const warnings: MatchWarning[] = [];
	const cpu = parts.processors;
	const board = parts.motherboards;
	const memory = parts.memory;
	const storage = parts.storage;
	const psu = parts.power;
	const pcCase = parts.cases;
	const gpu = parts.graphics;
	const cooler = parts.cooling;

	if (cpu?.socket && board?.socket && cpu.socket !== board.socket) {
		warnings.push(warning(
			'R1',
			'error',
			`${cpu.name} uses ${cpu.socket}. ${board.name} uses ${board.socket}.`,
			['processors', 'motherboards'],
		));
	}

	const draw = (cpu?.wattage ?? 0) * (cpu?.quantity ?? 1) + (gpu?.wattage ?? 0) * (gpu?.quantity ?? 1);
	if (psu?.wattage !== undefined && draw > 0 && psu.wattage < draw + HEADROOM_WATTS) {
		warnings.push(warning(
			'R2',
			'error',
			`${psu.name} supplies ${psu.wattage} W. Estimated draw needs ${draw + HEADROOM_WATTS} W (${draw} W plus ${HEADROOM_WATTS} W headroom).`,
			['power', ...(cpu?.wattage ? ['processors' as const] : []), ...(gpu?.wattage ? ['graphics' as const] : [])],
		));
	}

	if (memory && board && memory.memoryGeneration && board.memoryGeneration && memory.memoryGeneration !== board.memoryGeneration) {
		warnings.push(warning(
			'R3',
			'error',
			`${memory.name} is ${memory.memoryGeneration}. ${board.name} supports ${board.memoryGeneration}.`,
			['memory', 'motherboards'],
		));
	} else if (memory && board && (!memory.memoryGeneration || !board.memoryGeneration)) {
		warnings.push(warning(
			'R3',
			'error',
			`Memory generation is missing for ${memory.name} or ${board.name}, so they cannot be matched.`,
			['memory', 'motherboards'],
		));
	}

	const wantsM2 = storage?.storageInterface === 'M.2';
	if (wantsM2 && board && (storage.quantity ?? 1) > (board.m2Slots ?? 0)) {
		warnings.push(warning(
			'R4',
			'error',
			`${storage.quantity ?? 1} M.2 drives need ${storage.quantity ?? 1} slots; ${board.name} has ${board.m2Slots ?? 0}.`,
			['storage', 'motherboards'],
		));
	}

	if (board?.formFactor && pcCase?.supportedFormFactors && !pcCase.supportedFormFactors.includes(board.formFactor)) {
		warnings.push(warning(
			'R5',
			'error',
			`${board.name} does not fit ${pcCase.name}.`,
			['motherboards', 'cases'],
		));
	}

	if (cooler) {
		warnings.push(warning(
			'R6',
			'note',
			'Cooler clearance is not checked automatically. Confirm height with the case maker.',
			['cooling', ...(pcCase ? ['cases' as const] : [])],
		));
	}

	for (const slot of SINGLE_UNIT_SLOTS) {
		const part = parts[slot];
		if (part && (part.quantity ?? 1) > 1) {
			warnings.push(warning('R7', 'error', `One PC build can use only one ${part.name}.`, [slot]));
		}
	}

	const errors = warnings.some((item) => item.severity === 'error');
	const complete = REQUIRED_SLOTS.every((slot) => parts[slot]);
	const status = errors ? 'needs_attention' : complete ? 'compatible' : 'incomplete';
	return { status, warnings };
}

export function evaluateBuild(build: Build): MatchResult {
	return evaluateFacts(selectedFacts(build));
}

export function productFits(product: Product, build: Build): boolean {
	const slot = product.category as SlotId;
	const next = choosePart({ activeId: build.id, builds: [build] }, slot, productSlug(product)).builds[0];
	return !evaluateBuild(next).warnings.some((item) => item.severity === 'error' && item.slotIds.includes(slot));
}

export function filterOptions(category: SlotId, build: Build, list: readonly Product[]): Product[] {
	return list.filter((product) => product.category === category && productFits(product, build));
}
