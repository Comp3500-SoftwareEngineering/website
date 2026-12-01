import { categories, products, productSlug } from '../src/data/products';

export function seedDocuments() {
	return {
		categories: categories.map((category, order) => ({ _id: category.id, name: category.name, order })),
		products: products.map((product, order) => ({ _id: productSlug(product), order, ...product })),
	};
}

export function seedScript(): string {
	const { categories: cats, products: items } = seedDocuments();
	const upsert = (name: string, docs: { _id: string }[]) => `
{
	const docs = ${JSON.stringify(docs)};
	db.${name}.bulkWrite(docs.map((doc) => ({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } })));
	db.${name}.deleteMany({ _id: { $nin: docs.map((doc) => doc._id) } });
	print('${name}: ' + db.${name}.countDocuments());
}`;
	return `${upsert('categories', cats)}\n${upsert('products', items)}\n`;
}

if (import.meta.main) process.stdout.write(seedScript());
