/**
 * Compatibility rules for the Check build increment.
 *
 * The rules hold the judgements and the headroom value. They do not read the
 * catalogue and they do not render anything.
 */

/** Reserve above the CPU and GPU wattage. Motherboard, memory, storage and cooling are covered by this figure. */
export const HEADROOM_WATTS = 400;

export const MESSAGES = {
	pass: '這組零件通過相容性檢查。',
	socket: '處理器與主機板的插槽不相同。',
	power: '電源供應器未能覆蓋處理器與顯示卡功耗，並預留 400 W 餘量。',
	memory: '記憶體代數與主機板標示的代數不相同。',
	storage: '儲存裝置不是 M.2 介面。',
	chassis: '機箱與主機板的尺寸不相同。',
} as const;

export const SOCKET_RULE = 'CPU 插槽 = 主機板插槽';
export const POWER_RULE = `PSU 額定瓦數 ≥ CPU 瓦數 + GPU 瓦數 + ${HEADROOM_WATTS} W`;
export const MEMORY_RULE = '記憶體代數 = 主機板記憶體代數';
export const STORAGE_RULE = '儲存裝置 = M.2';
export const CHASSIS_RULE = '機箱尺寸 = 主機板尺寸';

/** The cooler record holds only its class, so no rule is claimed for it. */
export const COOLER_NOTE = '散熱器只記錄尺寸或類型，目錄未載明可支援的機箱空間，因此不設規則。';

function wattsOf(label: string, value: number | undefined): number {
	if (typeof value !== 'number' || Number.isNaN(value)) {
		throw new Error(`${label} 缺少瓦數資料，無法檢查功耗。`);
	}
	return value;
}

function textOf(label: string, value: string | undefined): string {
	if (!value) {
		throw new Error(`${label} 缺少規格資料，無法完成檢查。`);
	}
	return value;
}

/** A CPU and a motherboard conflict when their socket names differ. */
export function socketsDiffer(cpuSocket: string | undefined, boardSocket: string | undefined): boolean {
	return textOf('處理器或主機板的插槽', cpuSocket) !== textOf('處理器或主機板的插槽', boardSocket);
}

/** The power the PSU must supply: CPU + GPU + headroom. */
export function requiredPower(cpuWatts: number, gpuWatts: number): number {
	return wattsOf('處理器', cpuWatts) + wattsOf('顯示卡', gpuWatts) + HEADROOM_WATTS;
}

/** A PSU conflicts when its rated wattage is below the required power. */
export function powerIsShort(ratedWatts: number, requiredWatts: number): boolean {
	return wattsOf('電源供應器', ratedWatts) < requiredWatts;
}

/** A memory kit conflicts when its generation differs from the motherboard's. */
export function memoryGenerationDiffers(ramType: string | undefined, boardType: string | undefined): boolean {
	return textOf('記憶體或主機板的記憶體代數', ramType) !== textOf('記憶體或主機板的記憶體代數', boardType);
}

/** A drive conflicts when it does not use the M.2 interface. */
export function storageNotM2(form: string | undefined): boolean {
	return !textOf('儲存裝置的介面', form).startsWith('M.2');
}

/** A case conflicts when its size differs from the motherboard's. */
export function chassisSizeDiffers(chassisForm: string | undefined, boardForm: string | undefined): boolean {
	return textOf('機箱或主機板的尺寸', chassisForm) !== textOf('機箱或主機板的尺寸', boardForm);
}
