export type ProductKind = 'cpu' | 'gpu' | 'board' | 'ram' | 'storage' | 'psu' | 'case' | 'cooler';

export interface Product {
	category: string;
	code: string;
	kind: ProductKind;
	image?: string;
	imageAlt?: string;
	searchBrands?: readonly string[];
	latest?: boolean;
	featured?: boolean;
	name: string;
	price: string;
	spec: string;
	/** Compatibility facts used by Custom build match. Display copy stays in code and spec. */
	match?: ProductMatch;
}

export interface ProductMatch {
	socket?: string;
	wattage?: number;
	memoryGeneration?: string;
	formFactor?: string;
	/** Largest motherboard this case accepts, plus every smaller size. */
	supportedFormFactors?: readonly string[];
	m2Slots?: number;
	/** `M.2` or `SATA`. */
	storageInterface?: string;
}

export const categories = [
	{ id: 'processors', name: 'Processors' },
	{ id: 'graphics', name: 'Graphics cards' },
	{ id: 'motherboards', name: 'Motherboards' },
	{ id: 'memory', name: 'Memory' },
	{ id: 'storage', name: 'Storage' },
	{ id: 'power', name: 'Power supplies' },
	{ id: 'cases', name: 'Cases' },
	{ id: 'cooling', name: 'Cooling' },
] as const;

export const products: Product[] = [
	{ category: 'processors', code: 'CPU / AM5', name: 'AMD Ryzen 7 7800X3D', spec: '8C / 16T · 96 MB L3 · 120 W', price: 'HK$ 2,799', kind: 'cpu', latest: true, image: '/images/products/ryzen-7800x3d.webp', match: { socket: 'AM5', wattage: 120 } },
	{ category: 'processors', code: 'CPU / AM5', name: 'Ryzen 5 7600', spec: '6C / 12T · 38 MB cache · 65 W', price: 'HK$ 1,399', kind: 'cpu', image: '/images/products/ryzen-5-7600.webp', searchBrands: ['AMD'], match: { socket: 'AM5', wattage: 65 } },
	{ category: 'processors', code: 'CPU / LGA1700', name: 'Core i7-14700K', spec: '20C / 28T · 33 MB cache · 125 W', price: 'HK$ 3,199', kind: 'cpu', image: '/images/products/core-i7-14700k.webp', searchBrands: ['Intel'], match: { socket: 'LGA1700', wattage: 125 } },
	{ category: 'processors', code: 'CPU / LGA1700', name: 'Core i5-14600K', spec: '14C / 20T · 24 MB cache · 125 W', price: 'HK$ 2,299', kind: 'cpu', image: '/images/products/core-i5-14600k.webp', searchBrands: ['Intel'], match: { socket: 'LGA1700', wattage: 125 } },

	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'ASUS TUF Gaming GeForce RTX 4070 SUPER', spec: '12 GB GDDR6X · 220 W', price: 'HK$ 5,299', kind: 'gpu', latest: true, image: '/images/products/rtx4070-super-angle.webp', searchBrands: ['NVIDIA'], match: { wattage: 220 } },
	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'Radeon RX 7800 XT', spec: '16 GB GDDR6 · 263 W', price: 'HK$ 4,299', kind: 'gpu', image: '/images/products/radeon-rx-7800-xt.webp', searchBrands: ['AMD'], match: { wattage: 263 } },
	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'GeForce RTX 4060 Ti', spec: '8 GB GDDR6 · 160 W', price: 'HK$ 3,399', kind: 'gpu', image: '/images/products/geforce-rtx-4060-ti.webp', imageAlt: 'NVIDIA GeForce RTX 4060 Ti 8 GB Founders Edition graphics card', searchBrands: ['NVIDIA'], match: { wattage: 160 } },
	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'Radeon RX 7600 XT', spec: '16 GB GDDR6 · 190 W', price: 'HK$ 2,699', kind: 'gpu', image: '/images/products/radeon-rx-7600-xt.webp', imageAlt: 'Sapphire PULSE Radeon RX 7600 XT 16 GB graphics card', searchBrands: ['AMD'], match: { wattage: 190 } },

	{ category: 'motherboards', code: 'BOARD / AM5', name: 'B650 Steel WiFi', spec: 'ATX · DDR5 · Wi-Fi', price: 'HK$ 1,599', kind: 'board', image: '/images/products/b650-steel-legend-wifi.webp', match: { socket: 'AM5', memoryGeneration: 'DDR5', formFactor: 'ATX', m2Slots: 3 } },
	{ category: 'motherboards', code: 'BOARD / AM5', name: 'ASUS TUF GAMING B650-PLUS WIFI', spec: 'ATX · DDR5 · Wi-Fi', price: 'HK$ 1,699', kind: 'board', featured: true, image: '/images/products/tuf-b650.webp', match: { socket: 'AM5', memoryGeneration: 'DDR5', formFactor: 'ATX', m2Slots: 3 } },
	{ category: 'motherboards', code: 'BOARD / LGA1700', name: 'MAG B760 TOMAHAWK WIFI', spec: 'ATX · DDR5 · Wi-Fi', price: 'HK$ 1,799', kind: 'board', image: '/images/products/mag-b760-tomahawk-wifi.webp', searchBrands: ['MSI'], match: { socket: 'LGA1700', memoryGeneration: 'DDR5', formFactor: 'ATX', m2Slots: 3 } },
	{ category: 'motherboards', code: 'BOARD / LGA1700', name: 'Z790 AORUS ELITE AX', spec: 'ATX · DDR5 · Wi-Fi', price: 'HK$ 2,199', kind: 'board', image: '/images/products/z790-aorus-elite-ax.webp', searchBrands: ['Gigabyte', '技嘉'], match: { socket: 'LGA1700', memoryGeneration: 'DDR5', formFactor: 'ATX', m2Slots: 4 } },

	{ category: 'memory', code: 'RAM / DDR5', name: 'Flare X5 32 GB', spec: '2×16 GB · 6000 MT/s · CL30', price: 'HK$ 899', kind: 'ram', image: '/images/products/flare-x5-32gb.webp', searchBrands: ['G.SKILL', '芝奇'], match: { memoryGeneration: 'DDR5' } },
	{ category: 'memory', code: 'RAM / DDR5', name: 'Trident Z5 Neo RGB 32 GB', spec: '2×16 GB · 6000 MT/s · CL30', price: 'HK$ 999', kind: 'ram', image: '/images/products/trident-z5-neo-rgb-32gb.webp', searchBrands: ['G.SKILL', '芝奇'], match: { memoryGeneration: 'DDR5' } },
	{ category: 'memory', code: 'RAM / DDR5', name: 'Vengeance RGB 32 GB', spec: '2×16 GB · 6400 MT/s · CL36', price: 'HK$ 899', kind: 'ram', image: '/images/products/vengeance-rgb-32gb.webp', searchBrands: ['Corsair'], match: { memoryGeneration: 'DDR5' } },
	{ category: 'memory', code: 'RAM / DDR5', name: 'Fury Beast 64 GB', spec: '2×32 GB · 6000 MT/s · CL36', price: 'HK$ 1,599', kind: 'ram', image: '/images/products/fury-beast-64gb.webp', searchBrands: ['Kingston', '金士頓'], match: { memoryGeneration: 'DDR5' } },

	{ category: 'storage', code: 'SSD / NVMe', name: 'Samsung 990 PRO 2 TB', spec: 'M.2 2280 · PCIe 4.0 · 2 TB', price: 'HK$ 1,099', kind: 'storage', latest: true, image: '/images/products/990-pro.webp', match: { storageInterface: 'M.2' } },
	{ category: 'storage', code: 'SSD / NVMe', name: 'WD_BLACK SN850X 2 TB', spec: 'M.2 2280 · PCIe 4.0 · 2 TB', price: 'HK$ 999', kind: 'storage', image: '/images/products/sn850x-2tb.webp', searchBrands: ['Western Digital'], match: { storageInterface: 'M.2' } },
	{ category: 'storage', code: 'SSD / NVMe', name: 'Crucial T500 1 TB', spec: 'M.2 2280 · PCIe 4.0 · 1 TB', price: 'HK$ 699', kind: 'storage', image: '/images/products/crucial-t500-1tb.webp', match: { storageInterface: 'M.2' } },
	{ category: 'storage', code: 'SSD / NVMe', name: 'Kingston KC3000 1 TB', spec: 'M.2 2280 · PCIe 4.0 · 1 TB', price: 'HK$ 599', kind: 'storage', image: '/images/products/kingston-kc3000-1tb.webp', match: { storageInterface: 'M.2' } },

	{ category: 'power', code: 'PSU / 850 W', name: 'RM850e', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Gold', price: 'HK$ 899', kind: 'psu', image: '/images/products/corsair-rm850e.webp', searchBrands: ['Corsair'], match: { wattage: 850 } },
	{ category: 'power', code: 'PSU / 850 W', name: 'Straight Power 12', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Platinum', price: 'HK$ 1,099', kind: 'psu', image: '/images/products/straight-power-12-850w.webp', searchBrands: ['be quiet!'], match: { wattage: 850 } },
	{ category: 'power', code: 'PSU / 750 W', name: 'MAG A750GL PCIE5', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Gold', price: 'HK$ 699', kind: 'psu', image: '/images/products/msi-mag-a750gl.webp', searchBrands: ['MSI'], match: { wattage: 750 } },
	{ category: 'power', code: 'PSU / 1000 W', name: 'FOCUS GX-1000', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Gold', price: 'HK$ 1,299', kind: 'psu', image: '/images/products/seasonic-focus-gx-1000.webp', searchBrands: ['Seasonic', '海韻'], match: { wattage: 1000 } },

	{ category: 'cases', code: 'CASE / ATX', name: 'Fractal Design North Mid-Tower', spec: 'ATX · Walnut front panel · Tempered glass', price: 'HK$ 1,099', kind: 'case', latest: true, image: '/images/products/north.webp', match: { supportedFormFactors: ['ITX', 'mATX', 'ATX'] } },
	{ category: 'cases', code: 'CASE / ATX', name: 'H6 Flow', spec: 'ATX · Dual-chamber · Tempered glass', price: 'HK$ 999', kind: 'case', image: '/images/products/nzxt-h6-flow.webp', searchBrands: ['NZXT'], match: { supportedFormFactors: ['ITX', 'mATX', 'ATX'] } },
	{ category: 'cases', code: 'CASE / ATX', name: '4000D Airflow', spec: 'ATX · Airflow front panel · Tempered glass', price: 'HK$ 699', kind: 'case', image: '/images/products/corsair-4000d-airflow.webp', searchBrands: ['Corsair'], match: { supportedFormFactors: ['ITX', 'mATX', 'ATX', 'E-ATX'] } },
	{ category: 'cases', code: 'CASE / ATX', name: 'LANCOOL 216', spec: 'ATX · Mesh front panel · Tempered glass', price: 'HK$ 799', kind: 'case', image: '/images/products/lian-li-lancool-216.webp', searchBrands: ['Lian Li', '聯力'], match: { supportedFormFactors: ['ITX', 'mATX', 'ATX', 'E-ATX'] } },

	{ category: 'cooling', code: 'COOLER / 240', name: 'Liquid Freezer III 240', spec: '2×120 mm · AIO liquid cooler', price: 'HK$ 899', kind: 'cooler', image: '/images/products/arctic-liquid-freezer-iii-240.webp', searchBrands: ['ARCTIC'] },
	{ category: 'cooling', code: 'COOLER / DUAL TOWER', name: 'Thermalright Peerless Assassin 120 SE', spec: '2×120 mm · Dual-tower air cooler', price: 'HK$ 299', kind: 'cooler', featured: true, image: '/images/products/peerless-assassin.webp' },
	{ category: 'cooling', code: 'COOLER / DUAL TOWER', name: 'NH-D15 chromax.black', spec: '2×140 mm · Dual-tower air cooler', price: 'HK$ 899', kind: 'cooler', image: '/images/products/noctua-nh-d15-chromax-black.webp', searchBrands: ['Noctua'] },
	{ category: 'cooling', code: 'COOLER / 280', name: 'Kraken 280 RGB', spec: '2×140 mm · AIO liquid cooler', price: 'HK$ 1,399', kind: 'cooler', image: '/images/products/nzxt-kraken-280-rgb.webp', searchBrands: ['NZXT'] },
];

export const latestProducts = products.filter((product) => product.latest);

export const productSlug = (product: Product) => product.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
