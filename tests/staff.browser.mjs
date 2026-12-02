import { browserSession } from './helpers/browser.mjs';

const baseUrl = process.env.TEST_URL ?? 'http://localhost:4321';
const browser = browserSession(`storefront-staff-${process.pid}`);
const wait = (condition) => browser('wait', '--fn', condition);
const check = (source) => browser('eval', `(() => { ${source} })()`);
const heading = (text) => `document.querySelector('#staff-content h2')?.textContent === '${text}'`;
const tab = (name) => browser('click', `.staff-nav a[href='#${name}']`);
const enter = (view) => {
	browser('click', "#staff-content [data-role='staff']");
	wait(heading(view));
};

try {
	browser('open', `${baseUrl}/login/`);
	wait("document.readyState === 'complete'");
	check("if (document.querySelector('a[href=\"/staff/\"]')) throw Error('The built site links to the staff demo');");

	browser('open', `${baseUrl}/staff/`);
	wait("!!document.querySelector('#staff-content')");
	check('window.probe = document;');
	enter('Overview');
	tab('orders');
	wait(heading('Orders'));
	tab('inventory');
	wait(heading('Inventory'));

	browser('back');
	wait(`location.hash === '#orders' && ${heading('Orders')}`);
	browser('forward');
	wait(`location.hash === '#inventory' && ${heading('Inventory')}`);

	browser('click', "header nav a[href='/build/']");
	wait("location.pathname === '/build/' && !!document.querySelector('#custom-build')");
	browser('back');
	wait("location.pathname === '/staff/' && !!document.querySelector('#staff-demo') && !document.querySelector('#custom-build')");
	browser('forward');
	wait("location.pathname === '/build/' && !!document.querySelector('#custom-build') && !document.querySelector('#staff-demo')");
	browser('back');
	wait("location.pathname === '/staff/' && !!document.querySelector('#staff-demo')");
	check("if (window.probe !== document) throw Error('Full-page reload');");

	enter('Inventory');
	tab('orders');
	wait(heading('Orders'));
	browser('fill', ".staff-filters input[name='q']", 'adrian');
	browser('click', '.staff-filters button');
	wait("location.hash === '#orders?q=adrian' && document.querySelectorAll('.staff-orders tbody tr').length === 1");
	browser('back');
	wait("location.hash === '#orders' && document.querySelectorAll('.staff-orders tbody tr').length === 5");
	browser('click', ".staff-orders tbody a[href='#orders/SO-1048']");
	wait(heading('Order #SO-1048'));
	tab('orders');
	wait(heading('Orders'));

	tab('inventory');
	wait(heading('Inventory'));
	browser('fill', ".staff-filters input[name='q']", 'rtx4070');
	browser('click', '.staff-filters button');
	wait("document.querySelectorAll('.staff-stock tbody tr').length === 1");

	browser('click', '#site-search');
	wait("document.querySelector('dialog#search-modal')?.open === true");
	browser('fill', '#search-modal-input', 'ryzen');
	browser('press', 'Enter');
	wait("location.pathname === '/products/' && !document.querySelector('#staff-demo')");
	browser('back');
	wait("location.pathname === '/staff/' && !!document.querySelector('#staff-demo') && !document.querySelector('#result-count')");
	check(`
		if (document.querySelectorAll('.page-progress').length !== 1) throw Error('Loading bar missing or duplicated on the staff page');
		if (document.documentElement.scrollWidth > innerWidth) throw Error('Staff page overflows');
		if (window.probe !== document) throw Error('Full-page reload');
	`);

	console.log('Staff portal passed: history works inside the portal and across pages, and the built site does not link to it.');
} finally {
	browser('close');
}
