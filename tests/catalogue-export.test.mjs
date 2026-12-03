import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { catalogueJson } from '../scripts/catalogue-json.ts';

test('backend catalogue.json matches src/data/products.ts', () => {
	const file = readFileSync(new URL('../backend/internal/catalogue/catalogue.json', import.meta.url), 'utf8');
	assert.equal(file.replaceAll('\r\n', '\n'), catalogueJson(), 'run `bun run export:catalogue` and commit the result');
});
