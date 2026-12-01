import snapshot from './catalogue.json';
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

export const products = snapshot.products.map(({ slug: _slug, ...product }) => product) as unknown as Product[];

export const latestProducts = products.filter((product) => product.latest);

export const productSlug = (product: Product) => product.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
