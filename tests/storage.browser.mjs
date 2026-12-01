import { browserSession } from './helpers/browser.mjs';

const browser = browserSession(process.env.BROWSER_SESSION ?? `storefront-storage-${process.pid}`, true);
const bundle = await Bun.build({ entrypoints: ['tests/fixtures/storage-browser.mjs'], target: 'browser', minify: true });
if (!bundle.success) throw new AggregateError(bundle.logs, 'Storage browser bundle failed');
const source = await bundle.outputs[0].text();
const baseUrl = process.env.TEST_URL ?? 'http://localhost:4399';
const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response(source, {
	headers: { 'Content-Type': 'text/javascript', 'Access-Control-Allow-Origin': new URL(baseUrl).origin },
}) });
try {
	await browser('open', `${baseUrl}/build/`);
	console.log('Opened storage test browser.');
	await browser('wait', '--fn', 'document.querySelector("#custom-build:not([inert])")');
	console.log('Builder ready; checking IndexedDB.');
	console.log(await browser('eval', `import('http://127.0.0.1:${server.port}/storage.js').then(module => module.run())`));
} finally {
	server.stop();
}
