export type ProductKind = 'cpu' | 'gpu' | 'board' | 'ram' | 'storage' | 'psu' | 'case' | 'cooler';
type Specification = readonly [label: string, value: string];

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
	specifications: readonly [Specification, ...Specification[]];
	/** Compatibility facts used by Custom build match. */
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
	{ category: 'processors', code: 'CPU / AM5', name: 'AMD Ryzen 7 7800X3D', spec: '8C / 16T · 96 MB L3 · 120 W', price: 'HK$ 2,799', kind: 'cpu', latest: true, image: '/images/products/ryzen-7800x3d.webp', match: { socket: 'AM5', wattage: 120 }, specifications: [
		['CPU socket', 'AMD AM5'],
		['Cores / threads', '8 / 16'],
		['Max boost clock', '5.0 GHz'],
		['L3 cache', '96 MB'],
		['Default TDP', '120 W'],
	] },
	{ category: 'processors', code: 'CPU / AM5', name: 'Ryzen 5 7600', spec: '6C / 12T · 38 MB cache · 65 W', price: 'HK$ 1,399', kind: 'cpu', image: '/images/products/ryzen-5-7600.webp', searchBrands: ['AMD'], match: { socket: 'AM5', wattage: 65 }, specifications: [
		['CPU socket', 'AMD AM5'],
		['Cores / threads', '6 / 12'],
		['Max boost clock', '5.1 GHz'],
		['L2 + L3 cache', '38 MB'],
		['Default TDP', '65 W'],
	] },
	{ category: 'processors', code: 'CPU / LGA1700', name: 'Core i7-14700K', spec: '20C / 28T · 33 MB cache · 125 W', price: 'HK$ 3,199', kind: 'cpu', image: '/images/products/core-i7-14700k.webp', searchBrands: ['Intel'], match: { socket: 'LGA1700', wattage: 125 }, specifications: [
		['CPU socket', 'Intel LGA1700'],
		['Cores / threads', '20 (8 performance + 12 efficient) / 28'],
		['Max turbo frequency', '5.6 GHz'],
		['Intel Smart Cache', '33 MB'],
		['Processor base power', '125 W'],
		['Maximum turbo power', '253 W'],
	] },
	{ category: 'processors', code: 'CPU / LGA1700', name: 'Core i5-14600K', spec: '14C / 20T · 24 MB cache · 125 W', price: 'HK$ 2,299', kind: 'cpu', image: '/images/products/core-i5-14600k.webp', searchBrands: ['Intel'], match: { socket: 'LGA1700', wattage: 125 }, specifications: [
		['CPU socket', 'Intel LGA1700'],
		['Cores / threads', '14 (6 performance + 8 efficient) / 20'],
		['Max turbo frequency', '5.3 GHz'],
		['Intel Smart Cache', '24 MB'],
		['Processor base power', '125 W'],
		['Maximum turbo power', '181 W'],
	] },

	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'ASUS TUF Gaming GeForce RTX 4070 SUPER', spec: '12 GB GDDR6X · 220 W', price: 'HK$ 5,299', kind: 'gpu', latest: true, image: '/images/products/rtx4070-super-angle.webp', searchBrands: ['NVIDIA'], match: { wattage: 220 }, specifications: [
		['Video memory', '12 GB GDDR6X'],
		['Interface', 'PCIe 4.0'],
		['Reference graphics power', '220 W'],
		['Power connector', '1 × 16-pin'],
		['Card dimensions', '301 × 139 × 63 mm'],
		['Outputs', 'HDMI 2.1a, DisplayPort 1.4a'],
		['Warranty', '3 Years'],
	] },
	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'Radeon RX 7800 XT', spec: '16 GB GDDR6 · 263 W', price: 'HK$ 4,299', kind: 'gpu', image: '/images/products/radeon-rx-7800-xt.webp', searchBrands: ['AMD'], match: { wattage: 263 }, specifications: [
		['Video memory', '16 GB GDDR6'],
		['Interface', 'PCIe 4.0'],
		['Typical board power', '263 W (AMD reference)'],
		['Memory bus', '256-bit'],
		['Outputs', '2x DisplayPort 2.1, 2x HDMI 2.1'],
		['Recommended PSU', '700 W'],
		['Warranty', '3 Years'],
	] },
	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'GeForce RTX 4060 Ti', spec: '8 GB GDDR6 · 160 W', price: 'HK$ 3,399', kind: 'gpu', image: '/images/products/geforce-rtx-4060-ti.webp', imageAlt: 'NVIDIA GeForce RTX 4060 Ti 8 GB Founders Edition graphics card', searchBrands: ['NVIDIA'], match: { wattage: 160 }, specifications: [
		['Video memory', '8 GB GDDR6'],
		['Interface', 'PCIe 4.0'],
		['Reference graphics power', '160 W'],
		['Memory bus', '128-bit'],
		['Outputs', 'HDMI 2.1a, DisplayPort 1.4a'],
		['Warranty', '3 Years'],
	] },
	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'Radeon RX 7600 XT', spec: '16 GB GDDR6 · 190 W', price: 'HK$ 2,699', kind: 'gpu', image: '/images/products/radeon-rx-7600-xt.webp', imageAlt: 'Sapphire PULSE Radeon RX 7600 XT 16 GB graphics card', searchBrands: ['AMD'], match: { wattage: 190 }, specifications: [
		['Video memory', '16 GB GDDR6'],
		['Interface', 'PCIe 4.0'],
		['Typical board power', '190 W (AMD reference)'],
		['Memory bus', '128-bit'],
		['Outputs', '2x DisplayPort 2.1, 2x HDMI 2.1'],
		['Recommended PSU', '700 W'],
	] },

	{ category: 'motherboards', code: 'BOARD / AM5', name: 'B650 Steel WiFi', spec: 'ATX · DDR5 · Wi-Fi', price: 'HK$ 1,599', kind: 'board', image: '/images/products/b650-steel-legend-wifi.webp', match: { socket: 'AM5', memoryGeneration: 'DDR5', formFactor: 'ATX', m2Slots: 3 }, specifications: [
		['Chipset', 'AMD B650'],
		['CPU socket', 'AMD AM5'],
		['Form factor', 'ATX'],
		['Memory type', 'DDR5'],
		['DIMM slots', '4'],
		['M.2 SSD slots', '3'],
		['Wireless', 'Wi-Fi 6E'],
		['Ethernet', '2.5 GbE'],
		['Warranty', '3 Years'],
	] },
	{ category: 'motherboards', code: 'BOARD / AM5', name: 'ASUS TUF GAMING B650-PLUS WIFI', spec: 'ATX · DDR5 · Wi-Fi', price: 'HK$ 1,699', kind: 'board', featured: true, image: '/images/products/tuf-b650.webp', match: { socket: 'AM5', memoryGeneration: 'DDR5', formFactor: 'ATX', m2Slots: 3 }, specifications: [
		['Chipset', 'AMD B650'],
		['CPU socket', 'AMD AM5'],
		['Form factor', 'ATX'],
		['Memory type', 'DDR5'],
		['DIMM slots', '4'],
		['Max memory capacity', '256 GB'],
		['PCIe x16-length slots', '2 physical slots. The second runs at up to x4 and is disabled when M.2_3 is in use.'],
		['M.2 SSD slots', '3'],
		['SATA ports', '4'],
		['Wireless', 'Wi-Fi 6'],
		['Bluetooth', '5.2'],
		['Ethernet', '2.5 GbE'],
		['RGB lighting', 'ASUS Aura Sync support'],
		['Series', 'TUF GAMING'],
		['Warranty', '3 Years'],
	] },
	{ category: 'motherboards', code: 'BOARD / LGA1700', name: 'MAG B760 TOMAHAWK WIFI', spec: 'ATX · DDR5 · Wi-Fi', price: 'HK$ 1,799', kind: 'board', image: '/images/products/mag-b760-tomahawk-wifi.webp', searchBrands: ['MSI'], match: { socket: 'LGA1700', memoryGeneration: 'DDR5', formFactor: 'ATX', m2Slots: 3 }, specifications: [
		['Chipset', 'Intel B760'],
		['CPU socket', 'Intel LGA1700'],
		['Form factor', 'ATX'],
		['Memory type', 'DDR5'],
		['DIMM slots', '4'],
		['M.2 SSD slots', '3'],
		['Wireless', 'Wi-Fi 6E'],
		['Ethernet', '2.5 GbE'],
	] },
	{ category: 'motherboards', code: 'BOARD / LGA1700', name: 'Z790 AORUS ELITE AX', spec: 'ATX · DDR5 · Wi-Fi', price: 'HK$ 2,199', kind: 'board', image: '/images/products/z790-aorus-elite-ax.webp', searchBrands: ['Gigabyte', '技嘉'], match: { socket: 'LGA1700', memoryGeneration: 'DDR5', formFactor: 'ATX', m2Slots: 4 }, specifications: [
		['Chipset', 'Intel Z790'],
		['CPU socket', 'Intel LGA1700'],
		['Form factor', 'ATX'],
		['Memory type', 'DDR5'],
		['DIMM slots', '4'],
		['M.2 SSD slots', '4'],
		['Wireless', 'Wi-Fi 6E'],
		['Ethernet', '2.5 GbE'],
	] },

	{ category: 'memory', code: 'RAM / DDR5', name: 'Flare X5 32 GB', spec: '2×16 GB · 6000 MT/s · CL30', price: 'HK$ 899', kind: 'ram', image: '/images/products/flare-x5-32gb.webp', searchBrands: ['G.SKILL', '芝奇'], match: { memoryGeneration: 'DDR5' }, specifications: [
		['Memory type', 'DDR5'],
		['Total capacity', '32 GB'],
		['Kit configuration', '2 × 16 GB'],
		['Rated speed', '6,000 MT/s'],
		['CAS latency', 'CL30'],
		['Warranty', 'Limited Lifetime'],
	] },
	{ category: 'memory', code: 'RAM / DDR5', name: 'Trident Z5 Neo RGB 32 GB', spec: '2×16 GB · 6000 MT/s · CL30', price: 'HK$ 999', kind: 'ram', image: '/images/products/trident-z5-neo-rgb-32gb.webp', searchBrands: ['G.SKILL', '芝奇'], match: { memoryGeneration: 'DDR5' }, specifications: [
		['Memory type', 'DDR5'],
		['Total capacity', '32 GB'],
		['Kit configuration', '2 × 16 GB'],
		['Rated speed', '6,000 MT/s'],
		['CAS latency', 'CL30'],
		['Lighting', 'RGB'],
		['Warranty', 'Limited Lifetime'],
	] },
	{ category: 'memory', code: 'RAM / DDR5', name: 'Vengeance RGB 32 GB', spec: '2×16 GB · 6400 MT/s · CL36', price: 'HK$ 899', kind: 'ram', image: '/images/products/vengeance-rgb-32gb.webp', searchBrands: ['Corsair'], match: { memoryGeneration: 'DDR5' }, specifications: [
		['Memory type', 'DDR5'],
		['Total capacity', '32 GB'],
		['Kit configuration', '2 × 16 GB'],
		['Rated speed', '6,400 MT/s'],
		['CAS latency', 'CL36'],
		['Lighting', 'RGB'],
		['Warranty', 'Limited Lifetime'],
	] },
	{ category: 'memory', code: 'RAM / DDR5', name: 'Fury Beast 64 GB', spec: '2×32 GB · 6000 MT/s · CL36', price: 'HK$ 1,599', kind: 'ram', image: '/images/products/fury-beast-64gb.webp', searchBrands: ['Kingston', '金士頓'], match: { memoryGeneration: 'DDR5' }, specifications: [
		['Memory type', 'DDR5'],
		['Total capacity', '64 GB'],
		['Kit configuration', '2 × 32 GB'],
		['Rated speed', '6,000 MT/s'],
		['CAS latency', 'CL36'],
		['Warranty', 'Limited Lifetime'],
	] },

	{ category: 'storage', code: 'SSD / NVMe', name: 'Samsung 990 PRO 2 TB', spec: 'M.2 2280 · PCIe 4.0 · 2 TB', price: 'HK$ 1,099', kind: 'storage', latest: true, image: '/images/products/990-pro.webp', match: { storageInterface: 'M.2' }, specifications: [
		['Capacity', '2 TB'],
		['Form factor', 'M.2 2280'],
		['Interface', 'PCIe 4.0 ×4 (NVMe)'],
		['Sequential read (up to)', '7,450 MB/s'],
		['Sequential write (up to)', '6,900 MB/s'],
		['Write endurance', '1,200 TBW'],
		['Warranty', '5-Year Limited'],
	] },
	{ category: 'storage', code: 'SSD / NVMe', name: 'WD_BLACK SN850X 2 TB', spec: 'M.2 2280 · PCIe 4.0 · 2 TB', price: 'HK$ 999', kind: 'storage', image: '/images/products/sn850x-2tb.webp', searchBrands: ['Western Digital'], match: { storageInterface: 'M.2' }, specifications: [
		['Capacity', '2 TB'],
		['Form factor', 'M.2 2280'],
		['Interface', 'PCIe 4.0 ×4 (NVMe)'],
		['Sequential read (up to)', '7,300 MB/s'],
		['Sequential write (up to)', '6,600 MB/s'],
		['Write endurance', '1,200 TBW'],
		['Warranty', '5-Year Limited'],
	] },
	{ category: 'storage', code: 'SSD / NVMe', name: 'Crucial T500 1 TB', spec: 'M.2 2280 · PCIe 4.0 · 1 TB', price: 'HK$ 699', kind: 'storage', image: '/images/products/crucial-t500-1tb.webp', match: { storageInterface: 'M.2' }, specifications: [
		['Capacity', '1 TB'],
		['Form factor', 'M.2 2280'],
		['Interface', 'PCIe 4.0 ×4 (NVMe)'],
		['Sequential read (up to)', '7,300 MB/s'],
		['Sequential write (up to)', '6,800 MB/s'],
		['Write endurance', '600 TBW'],
		['Warranty', '5-Year Limited'],
	] },
	{ category: 'storage', code: 'SSD / NVMe', name: 'Kingston KC3000 1 TB', spec: 'M.2 2280 · PCIe 4.0 · 1 TB', price: 'HK$ 599', kind: 'storage', image: '/images/products/kingston-kc3000-1tb.webp', match: { storageInterface: 'M.2' }, specifications: [
		['Capacity', '1,024 GB'],
		['Form factor', 'M.2 2280'],
		['Interface', 'PCIe 4.0 ×4 (NVMe)'],
		['Sequential read (up to)', '7,000 MB/s'],
		['Sequential write (up to)', '6,000 MB/s'],
		['Write endurance', '800 TBW'],
		['Warranty', '5-Year Limited'],
	] },

	{ category: 'power', code: 'PSU / 850 W', name: 'RM850e', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Gold', price: 'HK$ 899', kind: 'psu', image: '/images/products/corsair-rm850e.webp', searchBrands: ['Corsair'], match: { wattage: 850 }, specifications: [
		['Rated output', '850 W'],
		['Form factor', 'ATX'],
		['PSU standard', 'ATX 3.0'],
		['GPU power support', 'PCIe 5.0'],
		['Efficiency rating', '80 PLUS Gold'],
		['Cabling', 'Fully modular'],
		['Warranty', '10-Year Limited'],
	] },
	{ category: 'power', code: 'PSU / 850 W', name: 'Straight Power 12', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Platinum', price: 'HK$ 1,099', kind: 'psu', image: '/images/products/straight-power-12-850w.webp', searchBrands: ['be quiet!'], match: { wattage: 850 }, specifications: [
		['Rated output', '850 W'],
		['Form factor', 'ATX'],
		['PSU standard', 'ATX 3.0'],
		['GPU power support', 'PCIe 5.0'],
		['Efficiency rating', '80 PLUS Platinum'],
		['Cabling', 'Fully modular'],
		['Warranty', '10-Year Limited'],
	] },
	{ category: 'power', code: 'PSU / 750 W', name: 'MAG A750GL PCIE5', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Gold', price: 'HK$ 699', kind: 'psu', image: '/images/products/msi-mag-a750gl.webp', searchBrands: ['MSI'], match: { wattage: 750 }, specifications: [
		['Rated output', '750 W'],
		['Form factor', 'ATX'],
		['PSU standard', 'ATX 3.0'],
		['GPU power support', 'PCIe 5.0'],
		['Efficiency rating', '80 PLUS Gold'],
		['Cabling', 'Fully modular'],
		['Warranty', '7-Year Limited'],
	] },
	{ category: 'power', code: 'PSU / 1000 W', name: 'FOCUS GX-1000', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Gold', price: 'HK$ 1,299', kind: 'psu', image: '/images/products/seasonic-focus-gx-1000.webp', searchBrands: ['Seasonic', '海韻'], match: { wattage: 1000 }, specifications: [
		['Rated output', '1,000 W'],
		['Form factor', 'ATX'],
		['PSU standard', 'ATX 3.0'],
		['GPU power support', 'PCIe 5.0'],
		['Efficiency rating', '80 PLUS Gold'],
		['Cabling', 'Fully modular'],
		['Warranty', '10-Year Limited'],
	] },

	{ category: 'cases', code: 'CASE / ATX', name: 'Fractal Design North Mid-Tower', spec: 'ATX · Walnut front panel · Tempered glass', price: 'HK$ 1,099', kind: 'case', latest: true, image: '/images/products/north.webp', match: { supportedFormFactors: ['ITX', 'mATX', 'ATX'] }, specifications: [
		['Case type', 'Mid-tower'],
		['Motherboard support', 'ATX, Micro-ATX, Mini-ITX'],
		['Front panel', 'Walnut'],
		['Side panel', 'Tempered glass'],
		['Max GPU length', '355 mm with front fans, 300 mm with a 360 mm front radiator'],
		['Max CPU cooler height', '170 mm'],
		['Warranty', '2-Year Limited'],
	] },
	{ category: 'cases', code: 'CASE / ATX', name: 'H6 Flow', spec: 'ATX · Dual-chamber · Tempered glass', price: 'HK$ 999', kind: 'case', image: '/images/products/nzxt-h6-flow.webp', searchBrands: ['NZXT'], match: { supportedFormFactors: ['ITX', 'mATX', 'ATX'] }, specifications: [
		['Case type', 'Dual-chamber mid-tower'],
		['Motherboard support', 'ATX, Micro-ATX, Mini-ITX'],
		['Side panel', 'Tempered glass'],
		['Max GPU length', '365 mm'],
		['Max CPU cooler height', '163 mm'],
		['Warranty', '2-Year Limited'],
	] },
	{ category: 'cases', code: 'CASE / ATX', name: '4000D Airflow', spec: 'ATX · Airflow front panel · Tempered glass', price: 'HK$ 699', kind: 'case', image: '/images/products/corsair-4000d-airflow.webp', searchBrands: ['Corsair'], match: { supportedFormFactors: ['ITX', 'mATX', 'ATX', 'E-ATX'] }, specifications: [
		['Case type', 'Mid-tower'],
		['Motherboard support', 'ATX, Micro-ATX, Mini-ITX, E-ATX (up to 305 × 277 mm)'],
		['Front panel', 'Airflow grille'],
		['Side panel', 'Tempered glass'],
		['Max GPU length', '360 mm'],
		['Max CPU cooler height', '170 mm'],
		['Warranty', '2-Year Limited'],
	] },
	{ category: 'cases', code: 'CASE / ATX', name: 'LANCOOL 216', spec: 'ATX · Mesh front panel · Tempered glass', price: 'HK$ 799', kind: 'case', image: '/images/products/lian-li-lancool-216.webp', searchBrands: ['Lian Li', '聯力'], match: { supportedFormFactors: ['ITX', 'mATX', 'ATX', 'E-ATX'] }, specifications: [
		['Case type', 'Mid-tower'],
		['Motherboard support', 'ATX, Micro-ATX, Mini-ITX, E-ATX (under 280 mm wide)'],
		['Front panel', 'Mesh'],
		['Side panel', 'Tempered glass'],
		['Max GPU length', '392 mm'],
		['Max CPU cooler height', '180.5 mm'],
		['Warranty', '2-Year Limited'],
	] },

	{ category: 'cooling', code: 'COOLER / 240', name: 'Liquid Freezer III 240', spec: '2×120 mm · AIO liquid cooler', price: 'HK$ 899', kind: 'cooler', image: '/images/products/arctic-liquid-freezer-iii-240.webp', searchBrands: ['ARCTIC'], specifications: [
		['Cooler type', 'All-in-one liquid cooler'],
		['Radiator size', '240 mm'],
		['Radiator dimensions', '277 × 120 × 38 mm'],
		['Fan configuration', '2 × 120 mm'],
		['CPU sockets', 'AMD AM5 / AM4, Intel LGA1851 / LGA1700'],
		['Warranty', '6-Year Limited'],
	] },
	{ category: 'cooling', code: 'COOLER / DUAL TOWER', name: 'Thermalright Peerless Assassin 120 SE', spec: '2×120 mm · Dual-tower air cooler', price: 'HK$ 299', kind: 'cooler', featured: true, image: '/images/products/peerless-assassin.webp', specifications: [
		['Cooler type', 'Dual-tower air cooler'],
		['Heatsink height', '155 mm'],
		['Fan configuration', '2 × 120 mm'],
		['CPU sockets', 'AMD AM5 / AM4, Intel LGA1851 / LGA1700 / LGA1200 / LGA115x'],
		['Heat pipes', '6 × 6 mm'],
		['Warranty', '3-Year Limited'],
	] },
	{ category: 'cooling', code: 'COOLER / DUAL TOWER', name: 'NH-D15 chromax.black', spec: '2×140 mm · Dual-tower air cooler', price: 'HK$ 899', kind: 'cooler', image: '/images/products/noctua-nh-d15-chromax-black.webp', searchBrands: ['Noctua'], specifications: [
		['Cooler type', 'Dual-tower air cooler'],
		['Total height', '168 mm with fans in standard position'],
		['Fan configuration', '2 × 140 mm'],
		['CPU sockets', 'AMD AM5 / AM4, Intel LGA1851 / LGA1700 / LGA1200 / LGA115x'],
		['Heat pipes', '6'],
		['Warranty', '6-Year Limited'],
	] },
	{ category: 'cooling', code: 'COOLER / 280', name: 'Kraken 280 RGB', spec: '2×140 mm · AIO liquid cooler', price: 'HK$ 1,399', kind: 'cooler', image: '/images/products/nzxt-kraken-280-rgb.webp', searchBrands: ['NZXT'], specifications: [
		['Cooler type', 'All-in-one liquid cooler'],
		['Radiator size', '280 mm'],
		['Fan configuration', '2 × 140 mm'],
		['Lighting', 'RGB fans'],
		['Warranty', '6-Year Limited'],
	] },
];

export const latestProducts = products.filter((product) => product.latest);

export const productSlug = (product: Product) => product.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
