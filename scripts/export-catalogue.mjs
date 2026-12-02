import { writeFileSync } from 'node:fs';
import { catalogueJson } from './catalogue-json.ts';

writeFileSync(new URL('../backend/internal/catalogue/catalogue.json', import.meta.url), catalogueJson());
console.log('wrote backend/internal/catalogue/catalogue.json');
