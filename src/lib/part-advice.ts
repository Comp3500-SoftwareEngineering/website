/**
 * Part advice.
 *
 * Three named sets that a customer can apply in one action, so the eight groups
 * do not have to be guessed. Every entry names a part that already exists in the
 * catalogue, and every set passes the current compatibility rules. The advice
 * adds no rule and no product; it only fills the form.
 */
import type { Product } from '../data/products';

export type BuildField = 'cpu' | 'board' | 'gpu' | 'psu' | 'ram' | 'storage' | 'case' | 'cooler';

export interface PresetPart {
	/** Catalogue name, matched exactly. */
	name: string;
	/** Why this part was chosen, shown under its select. */
	reason: string;
}

export interface Preset {
	id: string;
	label: string;
	note: string;
	parts: Record<BuildField, PresetPart>;
}

export const PRESETS: Preset[] = [
	{
		id: '1440p',
		label: '1440p 遊戲',
		note: '首頁的 AM5 參考配置，1440p 遊戲取向。',
		parts: {
			cpu: { name: 'Ryzen 7 7800X3D', reason: 'AM5、120 W，首頁 1440p 配置所用的處理器。' },
			board: { name: 'B650 Steel WiFi', reason: 'AM5、DDR5、ATX，與處理器同插槽。' },
			gpu: { name: 'GeForce RTX 4070 SUPER', reason: '220 W，與上一件處理器配成首頁配置。' },
			psu: { name: 'RM850e', reason: '850 W。需要功率 120 + 220 + 400 = 740 W，850 W 足夠。' },
			ram: { name: 'Flare X5 32 GB', reason: 'DDR5，與主機板同代數；32 GB 夠用。' },
			storage: { name: '990 PRO 2 TB', reason: 'M.2 2280，2 TB 可放遊戲。' },
			case: { name: 'North Mid-Tower', reason: 'ATX，與主機板同尺寸。' },
			cooler: { name: 'Liquid Freezer III 240', reason: '240 mm 水冷，120 W 處理器不需要更大的 280 mm。' },
		},
	},
	{
		id: 'entry',
		label: '入門遊戲',
		note: '價格較低，八件零件齊備。',
		parts: {
			cpu: { name: 'Ryzen 5 7600', reason: 'AM5、65 W，目錄中功耗最低的處理器。' },
			board: { name: 'B650 Steel WiFi', reason: 'AM5、DDR5、ATX，與處理器同插槽。' },
			gpu: { name: 'Radeon RX 7600 XT', reason: '190 W，目錄中價格最低的顯示卡。' },
			psu: { name: 'MAG A750GL PCIE5', reason: '750 W。需要功率 65 + 190 + 400 = 655 W，750 W 足夠。' },
			ram: { name: 'Flare X5 32 GB', reason: 'DDR5，與主機板同代數。' },
			storage: { name: 'Kingston KC3000 1 TB', reason: 'M.2 2280，1 TB 是較小的容量。' },
			case: { name: '4000D Airflow', reason: 'ATX，與主機板同尺寸，價格最低的機箱。' },
			cooler: { name: 'Peerless Assassin 120 SE', reason: '雙塔風冷，65 W 處理器用價格最低的散熱器。' },
		},
	},
	{
		id: 'intel',
		label: 'Intel 遊戲',
		note: '由 Intel 處理器開始，主機板同為 LGA1700。',
		parts: {
			cpu: { name: 'Core i5-14600K', reason: 'LGA1700、125 W，兩顆 Intel 處理器中價格較低。' },
			board: { name: 'MAG B760 TOMAHAWK WIFI', reason: 'LGA1700、DDR5、ATX，與處理器同插槽。' },
			gpu: { name: 'GeForce RTX 4060 Ti', reason: '160 W，750 W 電源仍可覆蓋 125 W 處理器。' },
			psu: { name: 'MAG A750GL PCIE5', reason: '750 W。需要功率 125 + 160 + 400 = 685 W，750 W 足夠。' },
			ram: { name: 'Vengeance RGB 32 GB', reason: 'DDR5，與主機板同代數。' },
			storage: { name: 'Crucial T500 1 TB', reason: 'M.2 2280，1 TB 容量。' },
			case: { name: 'H6 Flow', reason: 'ATX，與主機板同尺寸。' },
			cooler: { name: 'NH-D15 chromax.black', reason: '雙塔風冷，應對 125 W 處理器。' },
		},
	},
];

export interface ResolvedPart {
	index: number;
	name: string;
	reason: string;
}

export type ResolvedPreset = Record<BuildField, ResolvedPart>;

/** The order the page uses for its eight groups. */
export const FIELD_ORDER: BuildField[] = ['cpu', 'board', 'gpu', 'psu', 'ram', 'storage', 'case', 'cooler'];

export const FIELD_LABELS: Record<BuildField, string> = {
	cpu: '處理器',
	board: '主機板',
	gpu: '顯示卡',
	psu: '電源供應器',
	ram: '記憶體',
	storage: '儲存裝置',
	case: '機箱',
	cooler: '散熱',
};

/** Turn a preset's names into catalogue positions, so the page can select them. */
export function resolvePreset(preset: Preset, catalogue: Product[]): ResolvedPreset {
	const resolved = {} as ResolvedPreset;

	for (const field of FIELD_ORDER) {
		const part = preset.parts[field];
		const index = catalogue.findIndex((product) => product.name === part.name);
		if (index === -1) {
			throw new Error(`建議配置缺少零件：${part.name}`);
		}
		resolved[field] = { index, name: part.name, reason: part.reason };
	}

	return resolved;
}

function priceValue(price: string): number {
	const digits = price.replace(/[^\d]/g, '');
	return digits ? Number(digits) : 0;
}

/** Total of the eight parts, read from the catalogue prices. */
export function presetTotal(preset: Preset, catalogue: Product[]): number {
	return FIELD_ORDER.reduce((total, field) => {
		const name = preset.parts[field].name;
		const product = catalogue.find((item) => item.name === name);
		if (!product) throw new Error(`建議配置缺少零件：${name}`);
		return total + priceValue(product.price);
	}, 0);
}

export function formatTotal(total: number): string {
	return `HK$ ${total.toLocaleString('en-US')}`;
}
