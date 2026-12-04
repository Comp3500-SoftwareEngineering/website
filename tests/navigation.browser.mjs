import { browserSession } from './helpers/browser.mjs';
import { categories, products, productSlug } from '../src/data/products.ts';

const session = process.env.BROWSER_SESSION ?? `storefront-navigation-${process.pid}`;
const baseUrl = process.env.TEST_URL ?? 'http://localhost:4321';
const browser = browserSession(session);
const wait = (condition) => browser('wait', '--fn', condition);
const check = (source = '') => browser('eval', `(() => {
	if (window.navigationProbe.document !== document || window.navigationProbe.time !== performance.timeOrigin) throw Error('Full-page reload');
	${source}
})()`);
const clickInView = (selector) => {
	check(`
		const target = document.querySelector(${JSON.stringify(selector)});
		if (!target) throw Error('Missing click target: ' + ${JSON.stringify(selector)});
		target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
		const { left, right, top, bottom } = target.getBoundingClientRect();
		const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
		if (!target.contains(hit)) throw Error('Click target is outside the viewport or covered: ' + ${JSON.stringify(selector)});
	`);
	browser('click', selector);
};
const homeReady = "location.pathname === '/' && document.querySelector('#ac-title')";
const menu = '.ac-menu-toggle';
const nav = '#storefront-nav';
const menuOpen = "document.querySelector('.ac-menu-toggle').getAttribute('aria-expanded') === 'true'";
const openMenu = (key = 'Enter') => {
	browser('focus', menu);
	browser('press', key);
	wait(menuOpen);
};
const search = (query, count) => {
	browser('fill', '#site-search', query);
	browser('find', 'role', 'button', 'click', '--name', 'Search products');
	wait(`new URLSearchParams(location.search).get('q') === ${JSON.stringify(query)} && document.querySelector('#result-count')?.textContent === 'Products: ${count}'`);
	check(`if (document.querySelectorAll('[data-product]:not([hidden])').length !== ${count}) throw Error('Incorrect search results');`);
};

let stage = 'homepage navigation';
try {
	for (const route of ['/ac-prototype', '/ac-prototype/']) {
		browser('open', baseUrl + route);
		wait(`${homeReady} && document.readyState === 'complete'`);
	}
	browser('eval', 'window.navigationProbe = { document, time: performance.timeOrigin };');
	const featuredCase = products.find((product) => product.image === '/images/products/north.webp');
	if (featuredCase) check(`
		const spotlight = document.querySelector('.ac-spotlight');
		if (spotlight.getAttribute('href') !== ${JSON.stringify(`/products/${productSlug(featuredCase)}/`)}) throw Error('Wrong spotlight destination');
		if (spotlight.querySelector('strong').textContent !== ${JSON.stringify(featuredCase.name)}) throw Error('Wrong spotlight product');
	`);
	for (const width of [320, 390, 768, 1440]) {
		browser('set', 'viewport', String(width), '1000');
		check(`
			if (document.documentElement.scrollWidth > innerWidth) throw Error('Page overflow');
			const mark = document.querySelector('header a[aria-label="4RC home"] img');
			if (!mark || !mark.complete || mark.naturalWidth === 0) throw Error('The header logo did not load');
			if (mark.getBoundingClientRect().height < 20) throw Error('The header logo is too small to read');
			const logo = mark.closest('a').getBoundingClientRect();
			const nav = document.querySelector('${width < 768 ? menu : nav}').getBoundingClientRect();
			if (!nav.width || !nav.height) throw Error('Missing homepage navigation');
			if (logo.right > nav.left && logo.bottom > nav.top && nav.right > logo.left && nav.bottom > logo.top) throw Error('Header logo overlaps navigation');
			const columns = getComputedStyle(document.querySelector('.ac-products')).gridTemplateColumns.split(' ').length;
			if (columns !== ${width < 1024 ? 2 : 4}) throw Error('Incorrect responsive homepage columns');
			if (document.querySelector('.ac-primary').getBoundingClientRect().height < 44) throw Error('Small builder action');
		`);
	}
	check("if (document.querySelector('#storefront-nav a[aria-current=page]').pathname !== '/') throw Error('Home is not current');");
	browser('click', `${nav} a[href="/products/"]`);
	wait("location.pathname === '/products/'");
	browser('click', 'header a[aria-label="4RC home"]');
	wait(homeReady);
	check();
	browser('set', 'viewport', '390', '844');
	openMenu();
	browser('focus', `${nav} a[href="/products/"]`);
	browser('press', 'Escape');
	check(`if (${menuOpen} || !document.activeElement.matches('${menu}')) throw Error('Menu did not close and restore focus');`);
	openMenu('Space');
	browser('set', 'viewport', '768', '844');
	wait(`!(${menuOpen}) && document.querySelector('${nav}').checkVisibility()`);
	for (const href of ['/products/', '/', '/products/']) {
		browser('set', 'viewport', '768', '844');
		wait(`document.querySelector('${nav}').checkVisibility()`);
		browser('focus', `${nav} a[href="${href}"]`);
		browser('set', 'viewport', '390', '844');
		wait(`!document.querySelector('${nav}').checkVisibility()`);
		check(`if (!document.activeElement.matches('${menu}') || ${menuOpen}) throw Error('Breakpoint did not transfer focus to the closed Menu');`);
	}
	openMenu();
	browser('focus', `${nav} a[href="/products/"]`);
	check(`document.querySelector('${menu}').click()`);
	check(`if (${menuOpen} || document.querySelector('${nav}').checkVisibility() || !document.activeElement.matches('${menu}')) throw Error('Closing Menu without moving focus first left the navigation showing');`);
	for (const [path, ready] of [['/login/', '#login-card'], ['/build/', '#custom-build:not([inert])'], ['/products/', '#result-count']]) {
		openMenu();
		browser('click', `${nav} a[href="${path}"]`);
		wait(`location.pathname === ${JSON.stringify(path)} && document.querySelector(${JSON.stringify(ready)})`);
		check(`
			if (document.querySelectorAll('${nav}').length !== 1) throw Error('Expected one primary navigation');
			if (document.querySelector('${nav} a[aria-current=page]')?.pathname !== location.pathname) throw Error('Wrong active link');
			if (${menuOpen}) throw Error('Menu stayed open after navigation');
			if (document.documentElement.scrollWidth > innerWidth) throw Error('Mobile page overflow');
		`);
		clickInView('footer nav[aria-label="Footer navigation"] a[href="/"]');
		wait(homeReady);
		check();
	}
	browser('set', 'viewport', '1440', '1000');
	browser('click', '.ac-secondary');
	wait("location.pathname === '/products/' && document.querySelector('#result-count')");
	browser('click', 'nav[aria-label="Breadcrumb"] a[href="/"]');
	wait(homeReady);
	check();
	browser('set', 'viewport', '390', '844');
	browser('click', '.ac-secondary');
	wait("location.pathname === '/products/' && document.querySelector('#result-count')");
	browser('click', '.category-browser summary');
	openMenu();
	browser('focus', `${nav} a[href="/products/"]`);
	browser('press', 'Escape');
	check(`
		if (${menuOpen} || !document.activeElement.matches('${menu}')) throw Error('Catalogue overrode the header Menu focus');
		if (!document.querySelector('.category-browser').open) throw Error('The header Escape also closed Browse categories');
	`);
	browser('focus', '.category-browser summary');
	browser('press', 'Escape');
	check("if (document.querySelector('.category-browser').open || !document.activeElement.matches('.category-browser summary')) throw Error('Catalogue Escape no longer restores its own focus');");
	browser('click', 'header a[aria-label="4RC home"]');
	wait(homeReady);
	browser('set', 'viewport', '1440', '1000');
	console.log('Shared navigation smoke passed (keyboard, resizing, current-page links, legacy URLs and return to Home).');

	stage = 'catalogue layout';
	browser('click', '.ac-secondary');
	wait("location.pathname === '/products/' && document.querySelector('#result-count')?.textContent === 'Products: 32'");
	check(`
		const shown = [...document.querySelectorAll('.category-nav .category-count')].filter((count) => count.checkVisibility()).length;
		if (shown !== 9) throw Error('The catalogue categories do not show their product counts');
		const second = document.querySelectorAll('[data-section] .product-entry')[1];
		if (parseFloat(getComputedStyle(second).borderTopWidth) <= 0) throw Error('Catalogue rows have no divider');
	`);
	browser('eval', 'scrollTo(0, 900)');
	wait('scrollY > 800');
	check(`
		const row = document.querySelector('.category-horizontal').parentElement;
		const box = row.getBoundingClientRect();
		if (!row.contains(document.elementFromPoint(box.left + box.width / 2, 2))) throw Error('Products show above the stuck category row');
	`);
	for (const width of [1024, 1440]) {
		browser('set', 'viewport', String(width), '900');
		browser('eval', "scrollTo(0, 1400); document.querySelectorAll('.product-link')[14].focus({ preventScroll: true })");
		for (let step = 0; step < 8; step++) {
			browser('press', 'Shift+Tab');
			browser('wait', '150');
			check(`
				const row = document.querySelector('.category-horizontal').parentElement.getBoundingClientRect();
				const focused = document.activeElement;
				if (focused.classList.contains('product-link') && focused.getBoundingClientRect().top < row.bottom - 1) throw Error('The category row covers the focused product');
			`);
		}
	}
	browser('set', 'viewport', '1440', '1000');
	browser('eval', 'scrollTo(0, 0)');
	for (const product of products) {
		const route = `/products/${productSlug(product)}/`;
		stage = `catalogue sweep ${route}`;
		// Chrome limits history updates (see ui.bombadil.sh), so space the clicks out.
		browser('wait', '500');
		browser('click', 'header nav a[href="/products/"]');
		wait("!location.search && document.querySelector('#result-count')?.textContent === 'Products: 32'");
		clickInView(`main .product-link[href="${route}"]`);
		wait(`location.pathname === ${JSON.stringify(route)} && document.querySelector('main h1')?.textContent === ${JSON.stringify(product.name)}`);
		check(`if (document.title !== ${JSON.stringify(`${product.name} | Comp3500-SoftwareEngineering`)}) throw Error('Stale page title');`);
		for (const width of [320, 1440]) {
			browser('set', 'viewport', String(width), '1000');
			check(`
				const table = document.querySelector('table[aria-labelledby="product-specifications"]');
				if (!table || table.offsetWidth === 0) throw Error('Missing specifications table');
				const rows = Array.from(table.rows, row => [
					row.querySelector('th[scope=row]')?.textContent,
					row.querySelector('td')?.textContent,
				]);
				const expectedRows = ${JSON.stringify(product.specifications)};
				if (JSON.stringify(rows) !== JSON.stringify(expectedRows)) throw Error('Incorrect specifications');
				if (document.documentElement.scrollWidth > innerWidth) throw Error('Product detail overflow');
			`);
		}
		browser('click', `main a[href="/products/?category=${product.category}"]`);
		wait(`location.pathname === '/products/' && new URLSearchParams(location.search).get('category') === '${product.category}' && document.querySelector('#result-count')?.textContent === 'Products: 4'`);
		check();
	}
	console.log(`Catalogue sweep passed (all ${products.length} product routes).`);
	stage = 'catalogue search, history and categories';
	browser('click', '.category-nav [data-category=""]');
	wait("!location.search && document.querySelector('#result-count')?.textContent === 'Products: 32'");
	search('Intel', 2);
	search('NVIDIA', 2);
	browser('back');
	wait("document.querySelector('#site-search')?.value === 'Intel' && document.querySelector('#result-count')?.textContent === 'Products: 2'");
	check();
	browser('forward');
	wait("document.querySelector('#site-search')?.value === 'NVIDIA' && document.querySelector('#result-count')?.textContent === 'Products: 2'");
	check();
	clickInView('main .product-link[href^="/products/geforce-rtx-4060-ti/"]');
	wait("document.querySelector('[data-catalogue-return]')?.textContent.includes('search results')");
	browser('click', '[data-catalogue-return]');
	wait("location.pathname === '/products/' && document.querySelector('#catalogue-heading')?.textContent === 'All components' && document.querySelector('#site-search')?.value === 'NVIDIA' && document.querySelector('#result-count')?.textContent === 'Products: 2'");
	check();
	search('qzxdoesnotexist', 0);
	check("if (document.querySelector('#empty-results').hidden) throw Error('Missing empty state');");
	browser('click', '#empty-results a');
	wait("!location.search && document.querySelector('#result-count')?.textContent === 'Products: 32'");
	for (const category of ['graphics', 'memory']) {
		browser('click', `.category-nav [data-category="${category}"]`);
		wait(`new URLSearchParams(location.search).get('category') === '${category}' && document.querySelector('.category-nav [data-category="${category}"]')?.hasAttribute('aria-current')`);
		check();
	}
	browser('back');
	wait("new URLSearchParams(location.search).get('category') === 'graphics' && document.querySelector('.category-nav [data-category=graphics]')?.hasAttribute('aria-current')");
	check();
	browser('set', 'viewport', '390', '844');
	for (const category of categories) {
		browser('click', '.category-browser summary');
		browser('click', `.category-browser [data-category="${category.id}"]`);
		wait(`new URLSearchParams(location.search).get('category') === '${category.id}' && document.querySelector('#catalogue-heading')?.textContent === '${category.name}' && document.querySelector('.category-browser [data-category="${category.id}"]')?.hasAttribute('aria-current')`);
		check(`
			if (document.querySelector('.category-browser').open) throw Error('Category panel stayed open after selection');
			if (document.querySelectorAll('[data-product]:not([hidden])').length !== 4) throw Error('Category did not filter products');
			if (document.querySelectorAll('[data-section]:not([hidden])').length !== 1) throw Error('Unrelated categories visible');
		`);
	}
	for (const width of [320, 390, 768]) {
		browser('set', 'viewport', String(width), '844');
		browser('click', '.category-browser summary');
		check(`
			const panel = document.querySelector('.category-browser');
			const results = document.querySelector('[data-section]:not([hidden])');
			if (panel.getBoundingClientRect().bottom > results.getBoundingClientRect().top) throw Error('Categories obscure products');
			if (document.documentElement.scrollWidth > innerWidth) throw Error('Category panel overflow');
			for (const link of panel.querySelectorAll('a')) {
				if (link.getBoundingClientRect().height < 44 || link.scrollWidth > link.clientWidth) throw Error('Unusable category target');
			}
		`);
		browser('press', 'Escape');
		check("if (document.querySelector('.category-browser').open || document.activeElement !== document.querySelector('.category-browser summary')) throw Error('Escape did not restore focus');");
	}
	browser('set', 'viewport', '390', '844');
	browser('click', '.category-browser summary');
	browser('click', '.category-browser [data-category="graphics"]');
	wait("document.querySelector('#catalogue-heading')?.textContent === 'Graphics cards'");
	search('NVIDIA', 2);
	check("if (new URLSearchParams(location.search).get('category') !== 'graphics') throw Error('Search lost category');");
	browser('click', '.category-browser summary');
	browser('click', '.category-browser [data-category="processors"]');
	wait("document.querySelector('#catalogue-heading')?.textContent === 'Processors' && document.querySelector('#result-count')?.textContent === 'Products: 0'");
	check("if (document.querySelector('#site-search').value !== 'NVIDIA') throw Error('Category change lost search');");
	browser('click', '#empty-results a');
	wait("document.querySelector('#result-count')?.textContent === 'Products: 4' && !new URLSearchParams(location.search).has('q')");
	check("if (new URLSearchParams(location.search).get('category') !== 'processors') throw Error('Clear search lost category');");
	browser('focus', '.category-browser summary');
	browser('press', 'Enter');
	check("if (!document.querySelector('.category-browser').open) throw Error('Keyboard could not open categories');");
	browser('click', '.category-browser [data-category="processors"]');
	wait("!document.querySelector('.category-browser')?.open && document.querySelector('#result-count')?.textContent === 'Products: 4'");
	check();
	browser('focus', '.skip-link');
	browser('press', 'Enter');
	wait("location.hash === '#top' && document.querySelector('.category-browser [data-category=processors]')?.hasAttribute('aria-current')");
	check();
	browser('focus', '#site-search');
	check("if (getComputedStyle(document.activeElement).outlineStyle !== 'solid') throw Error('Missing keyboard focus');");
	for (const [category, title] of [['graphics', 'Graphics cards'], ['unknown', 'All components']]) {
		browser('open', `${baseUrl}/products/?category=${category}&q=NVIDIA`);
		wait(`document.querySelector('#catalogue-heading')?.textContent === '${title}' && document.querySelector('#result-count')?.textContent === 'Products: 2'`);
		browser('eval', 'window.navigationProbe = { document, time: performance.timeOrigin };');
		check(`if (!document.querySelector('.category-browser [data-category="${category === 'unknown' ? '' : category}"]')?.hasAttribute('aria-current')) throw Error('Incorrect direct-load category');`);
	}
	stage = 'PC Builder and responsive summary';
	browser('set', 'viewport', '390', '844');
	openMenu();
	browser('click', `${nav} a[href="/build/"]`);
	wait("document.querySelector('#build-match-status')?.textContent === 'Incomplete'");
	browser('click', '[data-slot="processors"] [data-select-slot]');
	check("if (document.activeElement.id !== 'picker-slot') throw Error('Picker did not receive focus');");
	clickInView('[data-part="ryzen-5-7600"]');
	wait("document.querySelector('#build-total')?.textContent === 'HK$ 1,399'");
	browser('set', 'viewport', '1280', '600');
	browser('click', '[data-slot="processors"] [data-select-slot]');
	clickInView('[data-part="amd-ryzen-7-7800x3d"]');
	wait("document.querySelector('#build-total')?.textContent === 'HK$ 2,799'");
	browser('click', '#build-next');
	wait("document.querySelector('#build-summary') && !document.querySelector('#build-summary').hidden");
	for (const [width, desktopHead] of [[390, false], [640, true]]) {
		browser('set', 'viewport', String(width), '844');
		check(`
			const head = document.querySelector('.build-summary-head');
			const headVisible = head.getClientRects().length > 0;
			const labelsVisible = document.querySelector('.build-summary-label').getClientRects().length > 0;
			if (headVisible !== ${desktopHead} || labelsVisible === ${desktopHead}) throw Error('Repeated or missing summary labels at ${width}px');
			if (headVisible) {
				const columns = getComputedStyle(head).gridTemplateColumns;
				for (const row of document.querySelectorAll('[data-summary-slot]')) {
					if (getComputedStyle(row).gridTemplateColumns !== columns) throw Error('Summary columns shifted');
				}
			}
		`);
	}
	console.log(`Navigation passed for ${products.length} product routes, repeated search, history, mobile categories and responsive layouts.`);
} catch (error) {
	console.error(`Navigation failed during ${stage}.`);
	try {
		console.error(browser('eval', `({ url: location.href, category: document.querySelector('#catalogue-heading')?.textContent, count: document.querySelector('#result-count')?.textContent })`));
		console.error(browser('console'));
		console.error(browser('errors'));
	} catch (diagnosticsError) {
		console.error(`Browser diagnostics unavailable: ${diagnosticsError.message}`);
	}
	throw error;
}
