import { categories, products, productSlug } from '../src/data/products';

export function catalogueJson(): string {
	const slots = categories.map((category) => ({
		id: category.id,
		slugs: products.filter((product) => product.category === category.id).map(productSlug),
	}));
	return `${JSON.stringify({ slots }, null, '\t')}\n`;
}
