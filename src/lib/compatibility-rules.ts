/**
 * Compatibility rules for the Check build increment.
 *
 * The rules hold the two judgements and the headroom value. They do not read
 * the catalogue and they do not render anything.
 */

/** Reserve above the CPU and GPU wattage. Motherboard, memory, storage and cooling are covered by this figure. */
export const HEADROOM_WATTS = 400;

export const MESSAGES = {
	pass: '這組零件通過相容性檢查。',
	socket: '處理器與主機板的插槽不相同。',
	power: '電源供應器未能覆蓋處理器與顯示卡功耗，並預留 400 W 餘量。',
} as const;

export const SOCKET_RULE = 'CPU 插槽 = 主機板插槽';
export const POWER_RULE = `PSU 額定瓦數 ≥ CPU 瓦數 + GPU 瓦數 + ${HEADROOM_WATTS} W`;

function wattsOf(label: string, value: number | undefined): number {
	if (typeof value !== 'number' || Number.isNaN(value)) {
		throw new Error(`${label} 缺少瓦數資料，無法檢查功耗。`);
	}
	return value;
}

/** A CPU and a motherboard conflict when their socket names differ. */
export function socketsDiffer(cpuSocket: string | undefined, boardSocket: string | undefined): boolean {
	if (!cpuSocket || !boardSocket) {
		throw new Error('處理器或主機板缺少插槽資料，無法檢查插槽。');
	}
	return cpuSocket !== boardSocket;
}

/** The power the PSU must supply: CPU + GPU + headroom. */
export function requiredPower(cpuWatts: number, gpuWatts: number): number {
	return wattsOf('處理器', cpuWatts) + wattsOf('顯示卡', gpuWatts) + HEADROOM_WATTS;
}

/** A PSU conflicts when its rated wattage is below the required power. */
export function powerIsShort(ratedWatts: number, requiredWatts: number): boolean {
	return wattsOf('電源供應器', ratedWatts) < requiredWatts;
}
