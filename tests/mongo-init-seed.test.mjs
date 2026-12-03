import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { seedDocuments } from '../scripts/seed-products.ts';

const script = readFileSync(new URL('../deploy/mongo/seed-catalogue.js', import.meta.url), 'utf8');
const catalogueFile = fileURLToPath(new URL('../src/data/catalogue.json', import.meta.url));

function runInit(env) {
	const inserted = {};
	const collection = (name) => ({ insertMany: (docs) => { inserted[name] = docs; } });
	const database = new Proxy({}, { get: (_, name) => collection(name) });
	const mongosh = { db: { getSiblingDB: (name) => { inserted.database = name; return database; } }, print: (line) => (inserted.log ??= []).push(line) };
	new Function('db', 'print', 'require', 'process', script)(mongosh.db, mongosh.print, createRequire(import.meta.url), { env });
	return inserted;
}

test('the init script loads exactly what `bun run seed:products` would load', () => {
	const inserted = runInit({ MONGO_DB: 'shop', CATALOGUE_FILE: catalogueFile });
	const expected = seedDocuments();
	assert.equal(inserted.database, 'shop');
	assert.deepEqual(JSON.parse(JSON.stringify(inserted.categories)), JSON.parse(JSON.stringify(expected.categories)));
	assert.deepEqual(JSON.parse(JSON.stringify(inserted.products)), JSON.parse(JSON.stringify(expected.products)));
	assert.ok(inserted.log.some((line) => /32 products/.test(line)));
});

test('the init script stops with a clear message when it has no database name or no catalogue', () => {
	assert.throws(() => runInit({ CATALOGUE_FILE: catalogueFile }), /MONGO_DB/);
	assert.throws(() => runInit({ MONGO_DB: 'shop', CATALOGUE_FILE: '/nope/catalogue.json' }), /catalogue/i);
});
