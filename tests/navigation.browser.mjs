import { execFileSync } from 'node:child_process';
import { categories, products, productSlug } from '../src/data/products.ts';

// Requires agent-browser and a running dev or preview server.
const session = `storefront-navigation-${process.pid}`;
const baseUrl = process.env.TEST_URL ?? 'http://localhost:4321';
const browser = (...args) => execFileSync('agent-browser', ['--session', session, ...args], { encoding: 'utf8', timeout: 30_000 });
const wait = (condition) => browser('wait', '--fn', condition);
const check = (source = '') => browser('eval', `(() => {
	if (window.navigationProbe.document !== document || window.navigationProbe.time !== performance.timeOrigin) throw Error('Full-page reload');
	${source}
})()`);
const search = (query, count) => {
	browser('fill', '#site-search', query);
	browser('find', 'role', 'button', 'click', '--name', 'Search products');
	wait(`new URLSearchParams(location.search).get('q') === ${JSON.stringify(query)} && document.querySelector('#result-count')?.textContent === 'Products: ${count}'`);
	check(`if (document.querySelectorAll('[data-product]:not([hidden])').length !== ${count}) throw Error('Incorrect search results');`);
};

try {
	browser('open', baseUrl);
	wait("document.readyState === 'complete'");
	browser('eval', 'window.navigationProbe = { document, time: performance.timeOrigin };');
	for (const width of [320, 390, 768, 1440]) {
		browser('set', 'viewport', String(width), '1000');
		check(`
			if (document.documentElement.scrollWidth > innerWidth) throw Error('Page overflow');
			const columns = getComputedStyle(document.querySelector('.catalogue-grid')).gridTemplateColumns.split(' ').length;
			if (columns !== ${width < 640 ? 1 : width < 1024 ? 2 : 4}) throw Error('Incorrect responsive columns');
			if (${width} < 640 && document.querySelector('.product-action').getBoundingClientRect().height < 44) throw Error('Small mobile action');
			if (${width} < 1024 && getComputedStyle(document.querySelector('.category-picker')).display === 'none') throw Error('Missing mobile categories');
		`);
	}
	browser('click', 'a.btn-action');
	wait("location.pathname === '/products/' && document.querySelector('#result-count')?.textContent === 'Products: 32'");
	for (const product of products) {
		// Keep automated history updates below Chromium's navigation flood limit.
		browser('wait', '500');
		const route = `/products/${productSlug(product)}/`;
		browser('click', `main .product-link[href="${route}"]`);
		wait(`location.pathname === ${JSON.stringify(route)} && document.querySelector('main h1')?.textContent === ${JSON.stringify(product.name)}`);
		check(`if (document.title !== ${JSON.stringify(`${product.name} | Comp3500-SoftwareEngineering`)}) throw Error('Stale page title');`);
		browser('click', `main a[href="/products/#${product.category}"]`);
		wait(`location.pathname === '/products/' && document.querySelector('[data-category-select]')?.value === '${product.category}' && document.querySelector('#result-count')?.textContent === 'Products: 32'`);
		check();
	}
	search('Intel', 2);
	search('NVIDIA', 2);
	browser('back');
	wait("document.querySelector('#site-search')?.value === 'Intel' && document.querySelector('#result-count')?.textContent === 'Products: 2'");
	check();
	browser('forward');
	wait("document.querySelector('#site-search')?.value === 'NVIDIA' && document.querySelector('#result-count')?.textContent === 'Products: 2'");
	check();
	search('qzxdoesnotexist', 0);
	check("if (document.querySelector('#empty-results').hidden) throw Error('Missing empty state');");
	browser('click', '#empty-results a');
	wait("!location.search && document.querySelector('#result-count')?.textContent === 'Products: 32'");
	for (const category of ['graphics', 'memory']) {
		browser('click', `[data-category="${category}"]`);
		wait(`location.hash === '#${category}' && document.querySelector('[data-category="${category}"]')?.hasAttribute('aria-current')`);
		check();
	}
	browser('back');
	wait("location.hash === '#graphics' && document.querySelector('[data-category=graphics]')?.hasAttribute('aria-current')");
	check();
	browser('set', 'viewport', '390', '844');
	for (const category of categories) {
		browser('select', '[data-category-select]', category.id);
		wait(`location.hash === '#${category.id}' && document.querySelector('[data-category-select]')?.value === '${category.id}' && document.querySelector('[data-category="${category.id}"]')?.hasAttribute('aria-current')`);
		check();
	}
	browser('focus', '.skip-link');
	browser('press', 'Enter');
	wait("location.hash === '#top' && document.querySelector('[data-category-select]')?.value === ''");
	check();
	browser('focus', '#site-search');
	check("if (getComputedStyle(document.activeElement).outlineStyle !== 'solid') throw Error('Missing keyboard focus');");
	console.log(`Navigation passed for ${products.length} product routes, repeated search, history, mobile categories and responsive layouts.`);
} catch (error) {
	console.error(browser('eval', `({ url: location.href, category: document.querySelector('[data-category-select]')?.value, count: document.querySelector('#result-count')?.textContent })`));
	console.error(browser('console'));
	console.error(browser('errors'));
	throw error;
} finally {
	browser('close');
}
