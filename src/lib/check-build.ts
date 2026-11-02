/**
 * The Check build function.
 *
 * Input: the four selected catalogue parts. Output: a pass, or a conflict that
 * names each failed rule. The function reads part data and calls the rules. It
 * does not decide layout and it does not write to the catalogue.
 */
import type { Product } from '../data/products';
import {
	HEADROOM_WATTS,
	MESSAGES,
	powerIsShort,
	requiredPower,
	socketsDiffer,
} from './compatibility-rules';

export interface BuildSubmission {
	cpu: Product;
	board: Product;
	gpu: Product;
	psu: Product;
}

export interface CheckResult {
	status: 'pass' | 'conflict';
	warnings: string[];
	socketConflict: boolean;
	powerConflict: boolean;
	cpuSocket: string;
	boardSocket: string;
	cpuWatts: number;
	gpuWatts: number;
	headroomWatts: number;
	requiredPower: number;
	ratedPower: number;
}

export function checkBuild({ cpu, board, gpu, psu }: BuildSubmission): CheckResult {
	const cpuWatts = cpu.wattage ?? 0;
	const gpuWatts = gpu.wattage ?? 0;
	const ratedPower = psu.wattage ?? 0;
	const neededPower = requiredPower(cpuWatts, gpuWatts);

	const socketConflict = socketsDiffer(cpu.socket, board.socket);
	const powerConflict = powerIsShort(ratedPower, neededPower);

	const warnings: string[] = [];
	if (socketConflict) warnings.push(MESSAGES.socket);
	if (powerConflict) warnings.push(MESSAGES.power);

	return {
		status: socketConflict || powerConflict ? 'conflict' : 'pass',
		warnings,
		socketConflict,
		powerConflict,
		cpuSocket: cpu.socket ?? '',
		boardSocket: board.socket ?? '',
		cpuWatts,
		gpuWatts,
		headroomWatts: HEADROOM_WATTS,
		requiredPower: neededPower,
		ratedPower,
	};
}
