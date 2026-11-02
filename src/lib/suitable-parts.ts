/**
 * Suitable-part marks.
 *
 * The check page can write `(合適)` after the name of a part that fits the parts
 * already chosen. The mark is a label only: it does not replace the check, and a
 * part without it can still be submitted and still be judged by the rules.
 *
 * A mark is given only when every rule that can already be decided passes. While
 * the other part a rule needs is missing, nothing is claimed and the option stays
 * unmarked.
 */
import type { Product } from '../data/products';
import { HEADROOM_WATTS } from './compatibility-rules';
import type { BuildField } from './part-advice';

/** The eight groups, with the parts chosen so far. A group may be unset. */
export type BuildSelection = Partial<Record<BuildField, Product>>;

export const SUITABLE_SUFFIX = '(合適)';

const wattsOf = (product: Product | undefined) =>
	typeof product?.wattage === 'number' ? product.wattage : undefined;

/** CPU + GPU + headroom, or nothing when either wattage is missing. */
function requiredFor(cpu: Product, gpu: Product): number | undefined {
	const cpuWatts = wattsOf(cpu);
	const gpuWatts = wattsOf(gpu);
	if (cpuWatts === undefined || gpuWatts === undefined) return undefined;
	return cpuWatts + gpuWatts + HEADROOM_WATTS;
}

export function isSuitable(field: BuildField, candidate: Product, selection: BuildSelection): boolean {
	switch (field) {
		case 'board': {
			const cpu = selection.cpu;
			if (!cpu?.socket || !candidate.socket) return false;
			if (candidate.socket !== cpu.socket) return false;

			const ram = selection.ram;
			if (ram?.memoryType && candidate.memoryType !== ram.memoryType) return false;

			const chassis = selection.case;
			if (chassis?.formFactor && candidate.formFactor !== chassis.formFactor) return false;

			return true;
		}

		case 'cpu': {
			let decided = false;

			const board = selection.board;
			if (board?.socket && candidate.socket) {
				decided = true;
				if (candidate.socket !== board.socket) return false;
			}

			const gpu = selection.gpu;
			const psu = selection.psu;
			const needed = gpu && psu ? requiredFor(candidate, gpu) : undefined;
			if (needed !== undefined && typeof psu?.wattage === 'number') {
				decided = true;
				if (psu.wattage < needed) return false;
			}

			return decided;
		}

		case 'gpu': {
			const cpu = selection.cpu;
			const psu = selection.psu;
			if (!cpu || !psu) return false;
			const needed = requiredFor(cpu, candidate);
			if (needed === undefined || typeof psu.wattage !== 'number') return false;
			return psu.wattage >= needed;
		}

		case 'psu': {
			const cpu = selection.cpu;
			const gpu = selection.gpu;
			if (!cpu || !gpu || typeof candidate.wattage !== 'number') return false;
			const needed = requiredFor(cpu, gpu);
			if (needed === undefined) return false;
			return candidate.wattage >= needed;
		}

		case 'ram': {
			const board = selection.board;
			if (!board?.memoryType || !candidate.memoryType) return false;
			return candidate.memoryType === board.memoryType;
		}

		case 'storage':
			return Boolean(candidate.storageForm?.startsWith('M.2'));

		case 'case': {
			const board = selection.board;
			if (!board?.formFactor || !candidate.formFactor) return false;
			return candidate.formFactor === board.formFactor;
		}

		case 'cooler':
			// The catalogue stores no clearance and no supported socket.
			return false;
	}
}
