import { categories, products, productSlug } from '../src/data/products';

export function seedDocuments() {
	return {
		categories: categories.map((category, order) => ({ _id: category.id, name: category.name, order })),
		products: products.map((product, order) => ({ _id: productSlug(product), order, ...product })),
	};
}

// The script travels through shells with different text encodings (PowerShell 5.1 pipes in the system code page), so keep it ASCII.
const ascii = (json: string) => json.replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

export function seedScript(force = false): string {
	const { categories: cats, products: items } = seedDocuments();
	const upsert = (name: string, docs: { _id: string }[]) => `
{
	if (!${force} && db.${name}.countDocuments() > 0) { print('${name}: already has ' + db.${name}.countDocuments() + ' documents, left alone (pass --force to overwrite)'); }
	else {
	const docs = ${ascii(JSON.stringify(docs))};
	db.${name}.bulkWrite(docs.map((doc) => ({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } })));
	db.${name}.deleteMany({ _id: { $nin: docs.map((doc) => doc._id) } });
	print('${name}: ' + db.${name}.countDocuments());
	}
}`;
	return `${upsert('categories', cats)}\n${upsert('products', items)}\n`;
}
