export type ProductKind = 'cpu' | 'gpu' | 'board' | 'ram' | 'storage' | 'psu' | 'case' | 'cooler';

export interface Product {
	category: string;
	code: string;
	kind: ProductKind;
	latest?: boolean;
	name: string;
	price: string;
	spec: string;
	/** CPU and motherboard socket, e.g. AM5 or LGA1700. */
	socket?: string;
	/** Rated power in watts for a CPU, GPU or PSU. */
	wattage?: number;
	/** Memory generation for a memory kit or a motherboard, e.g. DDR5. */
	memoryType?: string;
	/** Storage interface for an SSD, e.g. M.2 2280. */
	storageForm?: string;
	/** Board or case size, e.g. ATX. */
	formFactor?: string;
	/** Cooler class, e.g. 240 mm, dual tower, or 280 mm. */
	coolerType?: string;
}

export const categories = [
	{ id: 'processors', name: '處理器' },
	{ id: 'graphics', name: '顯示卡' },
	{ id: 'motherboards', name: '主機板' },
	{ id: 'memory', name: '記憶體' },
	{ id: 'storage', name: '儲存裝置' },
	{ id: 'power', name: '電源供應器' },
	{ id: 'cases', name: '機箱' },
	{ id: 'cooling', name: '散熱' },
] as const;

export const products: Product[] = [
	{ category: 'processors', code: 'CPU / AM5', name: 'Ryzen 7 7800X3D', spec: '8C / 16T · 96 MB L3 · 120 W', price: 'HK$ 2,799', kind: 'cpu', latest: true, socket: 'AM5', wattage: 120 },
	{ category: 'processors', code: 'CPU / AM5', name: 'Ryzen 5 7600', spec: '6C / 12T · 38 MB cache · 65 W', price: 'HK$ 1,399', kind: 'cpu', socket: 'AM5', wattage: 65 },
	{ category: 'processors', code: 'CPU / LGA1700', name: 'Core i7-14700K', spec: '20C / 28T · 33 MB cache · 125 W', price: 'HK$ 3,199', kind: 'cpu', socket: 'LGA1700', wattage: 125 },
	{ category: 'processors', code: 'CPU / LGA1700', name: 'Core i5-14600K', spec: '14C / 20T · 24 MB cache · 125 W', price: 'HK$ 2,299', kind: 'cpu', socket: 'LGA1700', wattage: 125 },

	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'GeForce RTX 4070 SUPER', spec: '12 GB GDDR6X · 220 W', price: 'HK$ 5,299', kind: 'gpu', latest: true, wattage: 220 },
	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'Radeon RX 7800 XT', spec: '16 GB GDDR6 · 263 W', price: 'HK$ 4,299', kind: 'gpu', wattage: 263 },
	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'GeForce RTX 4060 Ti', spec: '8 GB GDDR6 · 160 W', price: 'HK$ 3,399', kind: 'gpu', wattage: 160 },
	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'Radeon RX 7600 XT', spec: '16 GB GDDR6 · 190 W', price: 'HK$ 2,699', kind: 'gpu', wattage: 190 },

	{ category: 'motherboards', code: 'BOARD / AM5', name: 'B650 Steel WiFi', spec: 'ATX · DDR5 · Wi-Fi', price: 'HK$ 1,599', kind: 'board', socket: 'AM5', memoryType: 'DDR5', formFactor: 'ATX' },
	{ category: 'motherboards', code: 'BOARD / AM5', name: 'TUF GAMING B650-PLUS WIFI', spec: 'ATX · DDR5 · Wi-Fi', price: 'HK$ 1,699', kind: 'board', socket: 'AM5', memoryType: 'DDR5', formFactor: 'ATX' },
	{ category: 'motherboards', code: 'BOARD / LGA1700', name: 'MAG B760 TOMAHAWK WIFI', spec: 'ATX · DDR5 · Wi-Fi', price: 'HK$ 1,799', kind: 'board', socket: 'LGA1700', memoryType: 'DDR5', formFactor: 'ATX' },
	{ category: 'motherboards', code: 'BOARD / LGA1700', name: 'Z790 AORUS ELITE AX', spec: 'ATX · DDR5 · Wi-Fi', price: 'HK$ 2,199', kind: 'board', socket: 'LGA1700', memoryType: 'DDR5', formFactor: 'ATX' },

	{ category: 'memory', code: 'RAM / DDR5', name: 'Flare X5 32 GB', spec: '2×16 GB · 6000 MT/s · CL30', price: 'HK$ 899', kind: 'ram', memoryType: 'DDR5' },
	{ category: 'memory', code: 'RAM / DDR5', name: 'Trident Z5 Neo RGB 32 GB', spec: '2×16 GB · 6000 MT/s · CL30', price: 'HK$ 999', kind: 'ram', memoryType: 'DDR5' },
	{ category: 'memory', code: 'RAM / DDR5', name: 'Vengeance RGB 32 GB', spec: '2×16 GB · 6400 MT/s · CL36', price: 'HK$ 899', kind: 'ram', memoryType: 'DDR5' },
	{ category: 'memory', code: 'RAM / DDR5', name: 'Fury Beast 64 GB', spec: '2×32 GB · 6000 MT/s · CL36', price: 'HK$ 1,599', kind: 'ram', memoryType: 'DDR5' },

	{ category: 'storage', code: 'SSD / NVMe', name: '990 PRO 2 TB', spec: 'M.2 2280 · PCIe 4.0 · 2 TB', price: 'HK$ 1,099', kind: 'storage', latest: true, storageForm: 'M.2 2280' },
	{ category: 'storage', code: 'SSD / NVMe', name: 'WD_BLACK SN850X 2 TB', spec: 'M.2 2280 · PCIe 4.0 · 2 TB', price: 'HK$ 999', kind: 'storage', storageForm: 'M.2 2280' },
	{ category: 'storage', code: 'SSD / NVMe', name: 'Crucial T500 1 TB', spec: 'M.2 2280 · PCIe 4.0 · 1 TB', price: 'HK$ 699', kind: 'storage', storageForm: 'M.2 2280' },
	{ category: 'storage', code: 'SSD / NVMe', name: 'Kingston KC3000 1 TB', spec: 'M.2 2280 · PCIe 4.0 · 1 TB', price: 'HK$ 599', kind: 'storage', storageForm: 'M.2 2280' },

	{ category: 'power', code: 'PSU / 850 W', name: 'RM850e', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Gold', price: 'HK$ 899', kind: 'psu', wattage: 850 },
	{ category: 'power', code: 'PSU / 850 W', name: 'Straight Power 12', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Platinum', price: 'HK$ 1,099', kind: 'psu', wattage: 850 },
	{ category: 'power', code: 'PSU / 750 W', name: 'MAG A750GL PCIE5', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Gold', price: 'HK$ 699', kind: 'psu', wattage: 750 },
	{ category: 'power', code: 'PSU / 1000 W', name: 'FOCUS GX-1000', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Gold', price: 'HK$ 1,299', kind: 'psu', wattage: 1000 },

	{ category: 'cases', code: 'CASE / ATX', name: 'North Mid-Tower', spec: 'ATX · mesh panel · tempered glass', price: 'HK$ 1,099', kind: 'case', latest: true, formFactor: 'ATX' },
	{ category: 'cases', code: 'CASE / ATX', name: 'H6 Flow', spec: 'ATX · dual chamber · tempered glass', price: 'HK$ 999', kind: 'case', formFactor: 'ATX' },
	{ category: 'cases', code: 'CASE / ATX', name: '4000D Airflow', spec: 'ATX · airflow panel · tempered glass', price: 'HK$ 699', kind: 'case', formFactor: 'ATX' },
	{ category: 'cases', code: 'CASE / ATX', name: 'LANCOOL 216', spec: 'ATX · mesh panel · tempered glass', price: 'HK$ 799', kind: 'case', formFactor: 'ATX' },

	{ category: 'cooling', code: 'COOLER / 240', name: 'Liquid Freezer III 240', spec: '2×120 mm · liquid cooler', price: 'HK$ 899', kind: 'cooler', coolerType: '240 mm' },
	{ category: 'cooling', code: 'COOLER / DUAL TOWER', name: 'Peerless Assassin 120 SE', spec: '2×120 mm · dual tower', price: 'HK$ 299', kind: 'cooler', coolerType: 'dual tower' },
	{ category: 'cooling', code: 'COOLER / DUAL TOWER', name: 'NH-D15 chromax.black', spec: '2×140 mm · dual tower', price: 'HK$ 899', kind: 'cooler', coolerType: 'dual tower' },
	{ category: 'cooling', code: 'COOLER / 280', name: 'Kraken 280 RGB', spec: '2×140 mm · liquid cooler', price: 'HK$ 1,399', kind: 'cooler', coolerType: '280 mm' },
];

export const latestProducts = products.filter((product) => product.latest);
