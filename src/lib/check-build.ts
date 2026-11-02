/**
 * The Check build function.
 *
 * Input: the selected catalogue parts. The processor, motherboard, graphics
 * card, and power supply are required. Memory, storage, case, and cooler are
 * optional; an unset part raises no warning. Output: a pass, or a conflict that
 * names each failed rule. The function reads part data and calls the rules. It
 * does not decide layout and it does not write to the catalogue.
 */
import type { Product } from '../data/products';
import {
	COOLER_NOTE,
	HEADROOM_WATTS,
	MESSAGES,
	chassisSizeDiffers,
	memoryGenerationDiffers,
	powerIsShort,
	requiredPower,
	socketsDiffer,
	storageNotM2,
} from './compatibility-rules';

export interface BuildSubmission {
	cpu: Product;
	board: Product;
	gpu: Product;
	psu: Product;
	ram?: Product;
	storage?: Product;
	chassis?: Product;
	cooler?: Product;
}

export interface CheckResult {
	status: 'pass' | 'conflict';
	warnings: string[];
	notes: string[];
	socketConflict: boolean;
	powerConflict: boolean;
	memoryConflict: boolean;
	storageConflict: boolean;
	chassisConflict: boolean;
	cpuSocket: string;
	boardSocket: string;
	cpuWatts: number;
	gpuWatts: number;
	headroomWatts: number;
	requiredPower: number;
	ratedPower: number;
	ramType: string;
	boardMemoryType: string;
	storageForm: string;
	chassisForm: string;
	boardForm: string;
	coolerType: string;
}

export function checkBuild({ cpu, board, gpu, psu, ram, storage, chassis, cooler }: BuildSubmission): CheckResult {
	const cpuWatts = cpu.wattage ?? 0;
	const gpuWatts = gpu.wattage ?? 0;
	const ratedPower = psu.wattage ?? 0;
	const neededPower = requiredPower(cpuWatts, gpuWatts);

	const socketConflict = socketsDiffer(cpu.socket, board.socket);
	const powerConflict = powerIsShort(ratedPower, neededPower);
	const memoryConflict = ram ? memoryGenerationDiffers(ram.memoryType, board.memoryType) : false;
	const storageConflict = storage ? storageNotM2(storage.storageForm) : false;
	const chassisConflict = chassis ? chassisSizeDiffers(chassis.formFactor, board.formFactor) : false;

	const warnings: string[] = [];
	if (socketConflict) warnings.push(MESSAGES.socket);
	if (powerConflict) warnings.push(MESSAGES.power);
	if (memoryConflict) warnings.push(MESSAGES.memory);
	if (storageConflict) warnings.push(MESSAGES.storage);
	if (chassisConflict) warnings.push(MESSAGES.chassis);

	const notes: string[] = [];
	if (cooler) notes.push(COOLER_NOTE);

	const conflict = warnings.length > 0;

	return {
		status: conflict ? 'conflict' : 'pass',
		warnings,
		notes,
		socketConflict,
		powerConflict,
		memoryConflict,
		storageConflict,
		chassisConflict,
		cpuSocket: cpu.socket ?? '',
		boardSocket: board.socket ?? '',
		cpuWatts,
		gpuWatts,
		headroomWatts: HEADROOM_WATTS,
		requiredPower: neededPower,
		ratedPower,
		ramType: ram?.memoryType ?? '',
		boardMemoryType: board.memoryType ?? '',
		storageForm: storage?.storageForm ?? '',
		chassisForm: chassis?.formFactor ?? '',
		boardForm: board.formFactor ?? '',
		coolerType: cooler?.coolerType ?? '',
	};
}
