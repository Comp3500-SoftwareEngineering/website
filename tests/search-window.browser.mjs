import { browserSession } from './helpers/browser.mjs';

const baseUrl = process.env.TEST_URL ?? 'http://localhost:4321';
const browser = browserSession(`storefront-search-${process.pid}`);
const wait = (condition) => browser('wait', '--fn', condition);
const check = (source) => browser('eval', `(() => { ${source} })()`);
const open = "document.querySelector('dialog#search-modal')?.open === true";
const input = '#search-modal-input';

try {
	browser('open', `${baseUrl}/`);
	wait("document.readyState === 'complete'");
	check('window.probe = document;');

	browser('click', '#site-search');
	wait(open);
	check(`
		const dialog = document.querySelector('#search-modal');
		if (!dialog.matches(':modal')) throw Error('Not a modal dialog');
		if (!dialog.getAttribute('aria-label')) throw Error('Dialog has no name');
		if (!document.querySelector('${input}').getAttribute('aria-label')) throw Error('Search field has no label');
		if (!document.querySelector('.search-modal__back').getAttribute('aria-label')) throw Error('Close arrow has no label');
		if (document.activeElement.id !== 'search-modal-input') throw Error('Search field is not focused');
	`);

	browser('fill', input, 'ryzen 7600');
	wait("document.querySelectorAll('.search-item').length === 1");
	check(`
		const item = document.querySelector('.search-item');
		if (item.getAttribute('href') !== '/products/ryzen-5-7600/') throw Error('Wrong link: ' + item.getAttribute('href'));
		if (!item.textContent.includes('Processors')) throw Error('Shows the category id, not its name');
	`);

	browser('press', 'Escape');
	wait(`!(${open})`);
	check("if (document.activeElement.id !== 'site-search') throw Error('Focus did not return to the header search');");

	browser('click', '#site-search');
	wait(open);
	browser('fill', input, 'ryzen 7600');
	browser('press', 'Enter');
	wait("location.pathname === '/products/' && document.querySelector('#result-count')?.textContent === 'Products: 1'");
	check(`
		if (new URLSearchParams(location.search).get('q') !== 'ryzen 7600') throw Error('Query lost: ' + location.search);
		if (window.probe !== document) throw Error('Full-page reload');
		if (${open}) throw Error('Window stayed open after the search');
	`);

	browser('click', '#site-search');
	wait(open);
	check(`if (document.querySelector('${input}').value !== 'ryzen 7600') throw Error('The current query is not carried into the window');`);
	browser('click', '.search-item');
	wait("location.pathname === '/products/ryzen-5-7600/'");
	check(`if (${open}) throw Error('Window stayed open after choosing a result');`);

	browser('click', '#site-search');
	wait(open);
	browser('click', '.search-modal__back');
	wait(`!(${open})`);

	browser('set', 'viewport', '390', '844');
	browser('click', '#site-search');
	wait(open);
	browser('fill', input, 'ryzen');
	check(`
		const clear = document.querySelector('.search-modal__header [data-search-clear]').getBoundingClientRect();
		const panel = document.querySelector('.search-modal__panel').getBoundingClientRect();
		if (clear.right > panel.right || clear.right > innerWidth || clear.width === 0) throw Error('Clear search is cut off: ' + clear.right + ' of ' + panel.right);
	`);
	browser('click', '.search-modal__header [data-search-clear]');
	check(`if (document.querySelector('${input}').value !== '' || document.querySelector('.search-item')) throw Error('Clear did not clear');`);

	browser('open', `${baseUrl}/products/?category=processors`);
	wait("document.querySelector('#search-category')?.value === 'processors'");
	browser('fill', '#site-search', 'ryzen 7600');
	browser('find', 'role', 'button', 'click', '--name', 'Search products');
	wait(`new URLSearchParams(location.search).get('q') === 'ryzen 7600' && document.querySelector('#result-count')?.textContent === 'Products: 1'`);
	check(`
		if (new URLSearchParams(location.search).get('category') !== 'processors') throw Error('Header search lost the active category');
		if (document.querySelectorAll('dialog#search-modal').length !== 1) throw Error('Expected one search dialog');
	`);

	console.log('Search window passed: opens as a dialog, matches the catalogue, Enter searches, Escape closes and it fits a phone.');
} finally {
	browser('close');
}
