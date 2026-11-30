export type ProductKind = 'cpu' | 'gpu' | 'board' | 'ram' | 'storage' | 'psu' | 'case' | 'cooler';

export interface Product {
	category: string;
	code: string;
	kind: ProductKind;
	image?: string;
	imageAlt?: string;
	searchBrands?: readonly string[];
	latest?: boolean;
	name: string;
	price: string;
	spec: string;
	details?: readonly string[];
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
	{ category: 'processors', code: 'CPU / AM5', name: 'AMD Ryzen 7 7800X3D', spec: '8C / 16T · 96 MB L3 · 120 W', 
	   details: ['CPU Cores: 8','Threads: 16','Base Clock: 4.2 GHz','Boost Clock: 5.0 GHz','L3 Cache: 96MB 3D V-Cache','Process: 4nm TSMC','Socket: AM5','TDP: 120W','Memory: DDR5 (up to 5200MHz)','PCIe: 5.0 x16'], 
	   price: 'HK$ 2,799', kind: 'cpu', latest: true, image: '/images/products/ryzen-7800x3d.webp', match: { socket: 'AM5', wattage: 120 } },

	{ category: 'processors', code: 'CPU / AM5', name: 'Ryzen 5 7600', spec: '6C / 12T · 38 MB cache · 65 W',
	    details: ['CPU Cores: 6','Threads: 12','Base Clock: 4.7 GHz','Boost Clock: 5.3 GHz','L2 Cache: 6MB','L3 Cache: 32MB','Process: 5nm','Socket: AM5','TDP: 105W','Integrated Graphics: AMD Radeon'],
        price: 'HK$ 1,399', kind: 'cpu', searchBrands: ['AMD'],image: '/images/products/Ryzen 5 7600.webp', match: { socket: 'AM5', wattage: 65 } },

	{ category: 'processors', code: 'CPU / LGA1700', name: 'Core i7-14700K', spec: '20C / 28T · 33 MB cache · 125 W',
	    details: ['CPU Cores: 20 (8P + 12E)','Threads: 28','Base Clock: 3.4 GHz','Boost Clock: 5.6 GHz (Turbo Boost Max 3.0)','L3 Cache: 33MB','L2 Cache: 28MB','Socket: LGA1700','Base Power: 125W','Memory: DDR5 5600 / DDR4 3200','PCIe Lanes: 20','Chipset: 600 & 700 Series','Integrated Graphics: None','Unlocked: Yes'],
        price: 'HK$ 3,199', kind: 'cpu', searchBrands: ['Intel'],image: '/images/products/Core i7-14700K.webp', match: { socket: 'LGA1700', wattage: 125 } },

	{ category: 'processors', code: 'CPU / LGA1700', name: 'Core i5-14600K', spec: '14C / 20T · 24 MB cache · 125 W',
	    details: ['CPU Cores: 14 (6P + 8E)','Threads: 20','Boost Clock: 5.3 GHz (Turbo Boost Max 3.0)','L3 Cache: 24MB','L2 Cache: 20MB','Socket: LGA1700','Base Power: 125W','Memory: DDR5 5600 / DDR4 3200','PCIe Lanes: 20','Chipset: 600 & 700 Series','Integrated Graphics: Intel UHD Graphics 770','Unlocked: Yes'],
	    price: 'HK$ 2,299', kind: 'cpu', searchBrands: ['Intel'], image: '/images/products/Core i5-14600K.webp', match: { socket: 'LGA1700', wattage: 125 } },



	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'ASUS TUF Gaming GeForce RTX 4070 SUPER', spec: '12 GB GDDR6X · 220 W', 
	    details: ['Memory: 12GB GDDR6X','Interface: PCIe 4.0','DLSS 3: Supported','Outputs: HDMI 2.1a, DisplayPort 1.4a','Warranty: 3 Years'],
	    price: 'HK$ 5,299', kind: 'gpu', latest: true, image: '/images/products/rtx4070-super-angle.webp', searchBrands: ['NVIDIA'], match: { wattage: 220 } },

	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'Radeon RX 7800 XT', spec: '16 GB GDDR6 · 263 W',
        details: ['Boost Clock: 2565 MHz (OC)','Memory: 16GB GDDR6 256-bit','Memory Speed: 19.5 Gbps','Architecture: AMD RDNA 3','Interface: PCIe 4.0 x16','Outputs: 2x DisplayPort 2.1, 2x HDMI 2.1','Recommended PSU: 700W','Warranty: 3 Years'],
	    price: 'HK$ 4,299', kind: 'gpu', image: '/images/products/Radeon RX 7800 XT.webp', searchBrands: ['AMD'], match: { wattage: 263 } },

	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'GeForce RTX 4060 Ti', spec: '8 GB GDDR6 · 160 W',
	    details: ['Boost Clock: 2595 MHz (OC Edition)','Memory: 8GB GDDR6 128-bit','Memory Speed: 17 Gbps','Architecture: NVIDIA Ada Lovelace','Interface: PCIe 4.0 x16','DLSS 3: Supported','Outputs: HDMI 2.1a, DisplayPort 1.4a','Cooling: Dual Axial-tech Fans, 0dB Mode','Warranty: 3 Years'],
	    price: 'HK$ 3,399', kind: 'gpu', image: '/images/products/GeForce RTX 4060 Ti.webp', searchBrands: ['NVIDIA'], match: { wattage: 160 } },

	{ category: 'graphics', code: 'GPU / PCIe 4.0', name: 'Radeon RX 7600 XT', spec: '16 GB GDDR6 · 190 W',
		details: ['Stream Processors: 2048','Boost Clock: 2810 MHz (OC)','Memory: 16GB GDDR6 128-bit','Memory Speed: 18 Gbps','Architecture: AMD RDNA 3','Interface: PCIe 4.0 x16','Outputs: 2x DisplayPort 2.1, 2x HDMI 2.1','Recommended PSU: 700W'],
		price: 'HK$ 2,699', kind: 'gpu', image: '/images/products/Radeon RX 7600 XT.webp', searchBrands: ['AMD'], match: { wattage: 190 } },



	{ category: 'motherboards', code: 'BOARD / AM5', name: 'B650 Steel WiFi', spec: 'ATX · DDR5 · Wi-Fi',
		details: ['Socket: AM5','Chipset: AMD B650','Memory: 4x DDR5 DIMM, up to 256GB','Memory Support: DDR5 EXPO, up to 4000MHz','PCIe Slot: PCIe 5.0 x16','M.2 Slots: 3x M.2 (1x PCIe 5.0)','Network: WiFi 6E, 2.5Gb Ethernet','Form Factor: ATX','Features: BIOS FlashBack, Aura Sync RGB','Warranty: 3 Years'],
		price: 'HK$ 1,599', kind: 'board', image: '/images/products/B650 Steel WiFi.webp', match: { socket: 'AM5', memoryGeneration: 'DDR5', formFactor: 'ATX', m2Slots: 3 } },

	{ category: 'motherboards', code: 'BOARD / AM5', name: 'ASUS TUF GAMING B650-PLUS WIFI', spec: 'ATX · DDR5 · Wi-Fi', 
		details: ['Socket: AM5','Chipset: AMD B650','Memory: 4x DDR5 DIMM, up to 256GB','Memory Feature: AMD EXPO','PCIe Slot: PCIe 5.0 x16','M.2 Slots: 3x M.2 (1x PCIe 5.0)','Network: WiFi 6, 2.5Gb Ethernet','Form Factor: ATX','Features: BIOS FlashBack, Aura Sync RGB','Warranty: 3 Years'],
		price: 'HK$ 1,699', kind: 'board', image: '/images/products/tuf-b650.webp', match: { socket: 'AM5', memoryGeneration: 'DDR5', formFactor: 'ATX', m2Slots: 3 } },

	{ category: 'motherboards', code: 'BOARD / LGA1700', name: 'MAG B760 TOMAHAWK WIFI', spec: 'ATX · DDR5 · Wi-Fi',
		details: ['Socket: LGA1700','Chipset: Intel B760','Memory: 4x DDR5 DIMM, up to 256GB','Memory Feature: XMP 3.0, up to 7000+ MHz(OC)','PCIe Slot: PCIe 5.0 x16','M.2 Slots: 3x M.2 Gen4 x4','Network: WiFi 6E, Bluetooth 5.3, 2.5Gb Ethernet','Form Factor: ATX','Features: HDMI 2.1, DisplayPort 1.4'],
		price: 'HK$ 1,799', kind: 'board', searchBrands: ['MSI'], image: '/images/products/MAG B760 TOMAHAWK WIFI.webp', match: { socket: 'LGA1700', memoryGeneration: 'DDR5', formFactor: 'ATX', m2Slots: 3 } },

	{ category: 'motherboards', code: 'BOARD / LGA1700', name: 'Z790 AORUS ELITE AX', spec: 'ATX · DDR5 · Wi-Fi', 
		details: ['Socket: LGA1700','Chipset: Intel Z790','Memory: 4x DDR5 DIMM, up to 256GB','Memory Feature: XMP 3.0, up to 7600+ MHz(OC)','PCIe Slot: PCIe 5.0 x16','M.2 Slots: 4x M.2 Gen4 x4','Network: WiFi 6E, Bluetooth 5.3, 2.5Gb Ethernet','Form Factor: ATX','Features: EZ‑Latch, Q‑Flash Plus, HDMI 2.0, DisplayPort'],
		price: 'HK$ 2,199', kind: 'board', searchBrands: ['Gigabyte', '技嘉'], image: '/images/products/Z790 AORUS ELITE AX.webp', match: { socket: 'LGA1700', memoryGeneration: 'DDR5', formFactor: 'ATX', m2Slots: 4 } },



	{ category: 'memory', code: 'RAM / DDR5', name: 'Flare X5 32 GB', spec: '2×16 GB · 6000 MT/s · CL30', 
		details: ['Type: DDR5','Capacity: 32GB (2x16GB)','Speed: 6000 MT/s','Timing: CL30‑38‑38‑96','Voltage: 1.35V','Profile: AMD EXPO','Pin: 288‑pin DIMM','ECC: Non‑ECC','Form: Dual‑Channel Kit','Warranty: Limited Lifetime'],
		price: 'HK$ 899', kind: 'ram', searchBrands: ['G.SKILL', '芝奇'], image: '/images/products/Flare X5 32 GB.webp', match: { memoryGeneration: 'DDR5' } },

	{ category: 'memory', code: 'RAM / DDR5', name: 'Trident Z5 Neo RGB 32 GB', spec: '2×16 GB · 6000 MT/s · CL30', 
		details: ['Type: DDR5','Capacity: 32GB (2x16GB)','Speed: 6000 MT/s','Timing: CL32‑38‑38‑96','Voltage: 1.35V','Profile: AMD EXPO','Pin: 288‑pin DIMM','ECC: Non‑ECC','Form: Dual‑Channel Kit','Feature: RGB Lighting','Warranty: Limited Lifetime'],
		price: 'HK$ 999', kind: 'ram', searchBrands: ['G.SKILL', '芝奇'], image: '/images/products/Trident Z5 Neo RGB 32 GB.webp', match: { memoryGeneration: 'DDR5' } },

	{ category: 'memory', code: 'RAM / DDR5', name: 'Vengeance RGB 32 GB', spec: '2×16 GB · 6400 MT/s · CL36', 
		details: ['Type: DDR5','Capacity: 32GB (2x16GB)','Speed: 6000 MT/s','Timing: CL36‑38‑38‑96','Voltage: 1.35V','Profile: AMD EXPO','Pin: 288‑pin DIMM','ECC: Non‑ECC','Form: Dual‑Channel Kit','Feature: RGB Lighting','Color: Grey','Warranty: Limited Lifetime'],
		price: 'HK$ 899', kind: 'ram', searchBrands: ['Corsair'], image: '/images/products/Vengeance RGB 32 GB.webp', match: { memoryGeneration: 'DDR5' } },

	{ category: 'memory', code: 'RAM / DDR5', name: 'Fury Beast 64 GB', spec: '2×32 GB · 6000 MT/s · CL36', 
		details: ['Type: DDR5','Capacity: 64GB (2x32GB)','Speed: 6000 MT/s','Timing: CL30‑36‑36','Voltage: 1.4V','Profile: AMD EXPO, Intel XMP 3.0','Pin: 288‑pin DIMM','ECC: Non‑ECC','Form: Dual‑Channel Kit','Warranty: Limited Lifetime'],
		price: 'HK$ 1,599', kind: 'ram', searchBrands: ['Kingston', '金士頓'], image: '/images/products/Fury Beast 64 GB.webp', match: { memoryGeneration: 'DDR5' } },



	{ category: 'storage', code: 'SSD / NVMe', name: 'Samsung 990 PRO 2 TB', spec: 'M.2 2280 · PCIe 4.0 · 2 TB', 
		details: ['Capacity: 2TB','Form Factor: M.2 2280','Interface: PCIe 4.0 x4, NVMe 2.0','Sequential Read: 7450 MB/s','Sequential Write: 6900 MB/s','NAND: Samsung V‑NAND TLC','DRAM Cache: 2GB LPDDR4','TBW: 1200 TBW','Feature: AES‑256 Encryption','Warranty: 5‑Year Limited'],
		price: 'HK$ 1,099', kind: 'storage', latest: true, image: '/images/products/990-pro.webp', match: { storageInterface: 'M.2' } },

	{ category: 'storage', code: 'SSD / NVMe', name: 'WD_BLACK SN850X 2 TB', spec: 'M.2 2280 · PCIe 4.0 · 2 TB', 
		details: ['Capacity: 2TB','Form Factor: M.2 2280','Interface: PCIe 4.0 x4, NVMe 2.0','Sequential Read: 7300 MB/s','Sequential Write: 6600 MB/s','NAND: SanDisk TLC 3D NAND','TBW: 1200 TBW','Feature: Game Mode 2.0','Warranty: 5‑Year Limited'],
		price: 'HK$ 999', kind: 'storage', searchBrands: ['Western Digital'], image: '/images/products/WD_BLACK SN850X 2 TB.webp', match: { storageInterface: 'M.2' } },

	{ category: 'storage', code: 'SSD / NVMe', name: 'Crucial T500 1 TB', spec: 'M.2 2280 · PCIe 4.0 · 1 TB', 
		details: ['Capacity: 1TB','Form Factor: M.2 2280','Interface: PCIe 4.0 x4, NVMe','Sequential Read: 7300 MB/s','Sequential Write: 6800 MB/s','NAND: 3D TLC NAND','TBW: 600 TBW','Heatsink: No','Warranty: 5‑Year Limited'],
		price: 'HK$ 699', kind: 'storage', image: '/images/products/Crucial T500 1 TB.webp', match: { storageInterface: 'M.2' } },

	{ category: 'storage', code: 'SSD / NVMe', name: 'Kingston KC3000 1 TB', spec: 'M.2 2280 · PCIe 4.0 · 1 TB', 
		details: ['Capacity: 1TB','Form Factor: M.2 2280','Interface: PCIe 4.0 x4, NVMe','Sequential Read: 7000 MB/s','Sequential Write: 6000 MB/s','NAND: 3D TLC NAND','TBW: 800 TBW','Heatsink: No','Warranty: 5‑Year Limited'],
		price: 'HK$ 599', kind: 'storage',image: '/images/products/Kingston KC3000 1 TB.webp', match: { storageInterface: 'M.2' } },



	{ category: 'power', code: 'PSU / 850 W', name: 'RM850e', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Gold', 
		details: ['Wattage: 850W','Standard: ATX 3.1, PCIe 5.1','Efficiency: Cybenetics Gold','Modular: Fully‑Modular','Feature: Zero RPM Fan Mode, Native 12V‑2x6 GPU Connector','Noise Rating: Cybenetics Noise A‑','Size: 140×150×86mm','Form Factor: ATX','Warranty: 10‑Year Limited'],
		price: 'HK$ 899', kind: 'psu', searchBrands: ['Corsair'],image: '/images/products/RM850e.webp', match: { wattage: 850 } },

	{ category: 'power', code: 'PSU / 850 W', name: 'Straight Power 12', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Platinum', 
		details: ['Wattage: 750W','Standard: ATX 3.1, PCIe 5.1','Efficiency: 80‑Plus Gold','Modular: Fully‑Modular','Feature: Axial‑tech Dual‑Ball Fan, Conformal Coating, Native 12V‑2x6 GPU Connector','Protection: OPP/OVP/UVP/SCP/OCP/OTP','Size: 150×150×86mm','Form Factor: ATX','Warranty: 10‑Year Limited'],
		price: 'HK$ 1,099', kind: 'psu', searchBrands: ['be quiet!'],image: '/images/products/Straight Power 12.webp', match: { wattage: 850 } },

	{ category: 'power', code: 'PSU / 750 W', name: 'MAG A750GL PCIE5', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Gold', 
		details: ['Wattage: 750W','Standard: ATX 3.1, PCIe 5.1','Efficiency: 80‑Plus Gold','Modular: Fully‑Modular','Fan: 120mm Fluid Dynamic Bearing','Feature: Native 12V‑2x6 Dual‑Color GPU Connector','Protection: OPP/OVP/UVP/SCP/OCP/OTP','Size: 140×150×86mm','Form Factor: ATX','Warranty: 7‑Year Limited'],
		price: 'HK$ 699', kind: 'psu', searchBrands: ['MSI'],image: '/images/products/MAG A750GL PCIE5.webp', match: { wattage: 750 } },

	{ category: 'power', code: 'PSU / 1000 W', name: 'FOCUS GX-1000', spec: 'ATX 3.0 · PCIe 5.0 · 80 PLUS Gold', 
		details: ['Wattage: 1000W','Standard: ATX 3.1, PCIe 5.1','Efficiency: 80‑Plus Gold, Cybenetics Platinum','Modular: Fully‑Modular','Fan: 135mm Fluid Dynamic Bearing','Feature: S3FC Fanless Mode, Native 12V‑2x6 GPU Connector','Noise Rating: Cybenetics Noise A‑','Protection: OPP/OVP/UVP/SCP/OCP/OTP','Size: 140×150×86mm','Form Factor: ATX','Warranty: 10‑Year Limited'],
		price: 'HK$ 1,299', kind: 'psu', searchBrands: ['Seasonic', '海韻'],image: '/images/products/FOCUS GX-1000.webp', match: { wattage: 1000 } },



	{ category: 'cases', code: 'CASE / ATX', name: 'Fractal Design North Mid-Tower', spec: 'ATX · Walnut front panel · Tempered glass', 
		details: ['Type: Mid‑Tower','Motherboard: ATX, mATX, Mini‑ITX','Side Panel: Dark‑Tint Tempered Glass','Front Material: Real Walnut Wood','Pre‑Installed Fans: 2x140mm Aspect PWM','Max GPU Length: 355mm','Max CPU Cooler Height: 170mm','Front I/O: USB 3.2 Gen2x2 Type‑C, USB‑A, Audio','Radiator Support: Front‑360mm, Top‑240mm, Rear‑120mm','Dimension: 447×215×469mm','Weight: 7.7kg','Warranty: 2‑Year Limited'],
		price: 'HK$ 1,099', kind: 'case', latest: true, image: '/images/products/north.webp', match: { supportedFormFactors: ['ITX', 'mATX', 'ATX'] } },

	{ category: 'cases', code: 'CASE / ATX', name: 'H6 Flow', spec: 'ATX · Dual-chamber · Tempered glass', 
		details: ['Type: Mid‑Tower Dual‑Chamber','Motherboard: ATX, mATX, Mini‑ITX','Side Panel: Tempered Glass','Pre‑Installed Fans: 3x120mm F120Q DC','Max GPU Length: 365mm','Max CPU Cooler Height: 163mm','Max PSU Length: 200mm','Front I/O: 2xUSB3.2 Type‑A, 1xUSB3.2 Type‑C, Audio Jack','Radiator Support: Top‑360mm, Rear‑120mm','Drive Bays: 2x2.5",1x3.5"','Dimension: 435×287×415mm','Volume: 51.8L','Weight: 9.42kg','Warranty: 2‑Year Limited'],
		price: 'HK$ 999', kind: 'case', searchBrands: ['NZXT'],image: '/images/products/H6 Flow.webp', match: { supportedFormFactors: ['ITX', 'mATX', 'ATX'] } },

	{ category: 'cases', code: 'CASE / ATX', name: '4000D Airflow', spec: 'ATX · Airflow front panel · Tempered glass', 
		details: ['Type: Mid‑Tower','Motherboard: E‑ATX, ATX, mATX, Mini‑ITX','Side Panel: Tempered Glass','Pre‑Installed Fans: 2x120mm','Max GPU Length: 360mm','Max CPU Cooler Height: 170mm','Max PSU Length: 220mm','Front I/O: 1xUSB3.2 Gen2 Type‑C,1xUSB3.2 Gen1 Type‑A,Audio Jack','Radiator Support: Front‑360mm,Top‑280mm,Rear‑120mm','Drive Bays: 2x2.5",2x3.5"','Dimension: 453×230×466mm','Weight: 7.8kg','Warranty: 2‑Year Limited'],
		price: 'HK$ 699', kind: 'case', searchBrands: ['Corsair'],image: '/images/products/4000D Airflow.webp', match: { supportedFormFactors: ['ITX', 'mATX', 'ATX', 'E-ATX'] } },

	{ category: 'cases', code: 'CASE / ATX', name: 'LANCOOL 216', spec: 'ATX · Mesh front panel · Tempered glass', 
		details: ['Type: Mid‑Tower','Motherboard: E‑ATX(≤280mm), ATX, mATX, Mini‑ITX','Side Panel: 4mm Tempered Glass','Pre‑Installed Fans: 3x140mm PWM','Max GPU Length: 392mm','Max CPU Cooler Height: 180.5mm','Max PSU Length: 220mm','Front I/O: 1xUSB3.2 Gen2 Type‑C,2xUSB3.2 Gen1 Type‑A,Audio Jack','Radiator Support: Front‑360mm,Top‑360mm,Bottom‑240mm','Drive Bays: 4x2.5",2x3.5"','Dimension: 491.7×235×480.9mm','Warranty: 2‑Year Limited'],
		price: 'HK$ 799', kind: 'case', searchBrands: ['Lian Li', '聯力'],image: '/images/products/LANCOOL 216.webp', match: { supportedFormFactors: ['ITX', 'mATX', 'ATX', 'E-ATX'] } },



	{ category: 'cooling', code: 'COOLER / 240', name: 'Liquid Freezer III 240', spec: '2×120 mm · AIO liquid cooler',
		details: ['Type: AIO CPU Liquid Cooler','Radiator: 240mm Aluminum, 38mm Thickness','Pre‑Installed Fans: 2x120mm P12 PWM','Fan Speed: 200‑1800 RPM(PWM)','Pump Speed: 800‑2800 RPM(PWM)','Socket: Intel LGA1851/LGA1700, AMD AM5/AM4','Cold Plate: Copper Micro‑Skived Fins','Tube Length: 450mm','Thermal Paste: MX‑6 Included','Feature: Integrated VRM Aux Fan, Single‑Cable Design','Weight: 1490g','Warranty: 6‑Year Limited'], 
		price: 'HK$ 899', kind: 'cooler', searchBrands: ['ARCTIC'] , image: '/images/products/Liquid Freezer III 240.webp'},  

	{ category: 'cooling', code: 'COOLER / DUAL TOWER', name: 'Thermalright Peerless Assassin 120 SE', spec: '2×120 mm · Dual-tower air cooler', 
		details: ['Type: Dual‑Tower Air CPU Cooler','Heatpipe: 6x6mm AGHP Heatpipe','Pre‑Installed Fans: 2x120mm TL‑C12C PWM','Fan Speed: 300‑1550 RPM(PWM)','Noise: 25.6 dBA Max','Socket: Intel LGA1851/LGA1700/LGA1200/LGA115X, AMD AM5/AM4','Base: Nickel‑Plated Pure Copper','Dimension: 125×135×155mm','Weight: 730g','Thermal Paste: TF7 Included','Feature: AGHP 4.0 Reverse Heat Pipe Technology','Warranty: 3‑Year Limited'],
		price: 'HK$ 299', kind: 'cooler', image: '/images/products/peerless-assassin.webp' },

	{ category: 'cooling', code: 'COOLER / DUAL TOWER', name: 'NH-D15 chromax.black', spec: '2×140 mm · Dual-tower air cooler',
		details: ['Type: Dual‑Tower Air CPU Cooler','Heatpipe: 6x6mm Nickel‑Plated Copper Heatpipe','Pre‑Installed Fans: 2x140mm NF‑A15 HS‑PWM chromax.black','Fan Speed: 300‑1500 RPM(PWM)','Socket: Intel LGA1851/LGA1700/LGA1200/LGA115X, AMD AM5/AM4','Base: Nickel‑Plated Pure Copper','Dimension: 165×150×161mm','Weight: 1320g','Thermal Paste: NT‑H1 Included','Feature: SecuFirm2 Mounting Kit, All‑Black Chromax Finish','Warranty: 6‑Year Limited'], 
		price: 'HK$ 899', kind: 'cooler', searchBrands: ['Noctua'], image: '/images/products/NH-D15 chromax.black.webp' },

	{ category: 'cooling', code: 'COOLER / 280', name: 'Kraken 280 RGB', spec: '2×140 mm · AIO liquid cooler', 
		details: ['Type: AIO CPU Liquid Cooler','Radiator: 280mm Aluminum, 30mm Thickness','Pre‑Installed Fans: 2x140mm F140 RGB Core','Fan Speed: 500‑1500 ±150 RPM(PWM)','Pump Speed: 800‑2800 ±300 RPM(PWM)','Socket: Intel LGA1851/LGA1700/LGA1200/LGA115X, AMD AM5/AM4','Cold Plate: Copper','Tube Length: 400mm','Feature: 1.54‑inch 240×240 LCD Display, Nylon‑Braided Tubing, CAM Software Support','Dimension: 315×143×30mm','Warranty: 6‑Year Limited'],
		price: 'HK$ 1,399', kind: 'cooler', searchBrands: ['NZXT'] , image: '/images/products/Kraken 280 RGB.webp'},

];

export const latestProducts = products.filter((product) => product.latest);

export const productSlug = (product: Product) => product.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
