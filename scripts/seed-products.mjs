import { seedScript } from './seed-products.ts';

process.stdout.write(seedScript(process.argv.includes('--force')));
