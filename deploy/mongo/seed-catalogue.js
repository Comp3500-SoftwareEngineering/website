// Runs once, on the first start with an empty data volume, after init.js has created the app user.
const fs = require('fs');

const database = process.env.MONGO_DB;
if (!database) throw new Error('seed-catalogue: MONGO_DB is not set');
const file = process.env.CATALOGUE_FILE || '/seed/catalogue.json';
if (!fs.existsSync(file)) throw new Error(`seed-catalogue: the catalogue file ${file} is missing; mount src/data/catalogue.json there`);

const { categories, products } = JSON.parse(fs.readFileSync(file, 'utf8'));
const target = db.getSiblingDB(database);
target.categories.insertMany(categories.map(({ id, name }, order) => ({ _id: id, name, order })));
target.products.insertMany(products.map(({ slug, ...product }, order) => ({ _id: slug, order, ...product })));
print(`seed-catalogue: loaded ${categories.length} categories and ${products.length} products into ${database}`);
