import { browserSession } from './helpers/browser.mjs';

const session = process.env.BROWSER_SESSION ?? `storefront-progress-${process.pid}`;
const baseUrl = process.env.TEST_URL ?? 'http://localhost:4321';
const browser = browserSession(session);
const wait = (condition) => browser('wait', '--fn', condition);
const check = (source) => browser('eval', `(() => { ${source} })()`);

const bar = "document.querySelector('.page-progress')";
const hidden = `(!${bar} || !${bar}.classList.contains('is-active'))`;
const active = `Boolean(${bar}?.classList.contains('is-active'))`;
const click = (href) => browser('click', `header nav a[href="${href}"]`);

try {
	browser('open', `${baseUrl}/`);
	wait("document.readyState === 'complete'");
	check(`if (!${hidden}) throw Error('Bar visible on first load');`);
	check(`
		window.probe = { document, hold: false, release: [] };
		const real = window.fetch;
		window.fetch = (...args) => window.probe.hold
			? new Promise((resolve, reject) => window.probe.release.push(() => real(...args).then(resolve, reject)))
			: real(...args);
		window.probe.hold = true;
	`);

	click('/build/');
	wait(active);
	check(`
		const element = ${bar};
		const style = getComputedStyle(element);
		const box = element.getBoundingClientRect();
		if (style.position !== 'fixed' || box.top !== 0 || box.height < 2 || box.height > 4) throw Error('Bar is not a thin line at the top');
		if (style.pointerEvents !== 'none') throw Error('Bar blocks clicks');
		if (element.getAttribute('aria-hidden') !== 'true') throw Error('Decorative bar is announced');
		if (document.documentElement.scrollWidth > innerWidth) throw Error('Bar causes overflow');
		if (box.width > innerWidth / 2) throw Error("Bar first appears almost full: " + box.width);
		window.probe.element = element;
		window.probe.firstWidth = box.width;
	`);
	wait(`${bar}.getBoundingClientRect().width > window.probe.firstWidth + 10`);
	check(`if (${bar}.getBoundingClientRect().width >= innerWidth) throw Error('Full before the page arrived');`);

	check('window.probe.hold = false; window.probe.release.splice(0).forEach((go) => go());');
	wait("location.pathname === '/build/'");
	wait(hidden);
	check(`
		if (window.probe.document !== document) throw Error('Full-page reload');
		if (document.querySelectorAll('.page-progress').length !== 1 || ${bar} !== window.probe.element) throw Error('Bar was not kept across the swap');
		window.probe.hold = true;
	`);

	check(`
		window.probe.restart = undefined;
		window.probe.hold = false;
		document.addEventListener('astro:page-load', () => {
			window.probe.full = document.querySelector('.page-progress').style.transform;
			window.probe.hold = true;
			setTimeout(() => {
				document.addEventListener('astro:before-preparation', () => requestAnimationFrame(() => {
					window.probe.restart = document.querySelector('.page-progress').getBoundingClientRect().width;
				}), { once: true });
				document.querySelector('header nav a[href="/build/"]').click();
			}, 220);
		}, { once: true });
		document.querySelector('header nav a[href="/products/"]').click();
	`);
	wait('window.probe.restart !== undefined');
	check(`
		if (window.probe.full !== 'scaleX(1)') throw Error('Done did not fill the bar: ' + window.probe.full);
		if (window.probe.restart > innerWidth / 2) throw Error('A new load starts from a full bar: ' + window.probe.restart);
		window.probe.hold = false;
		window.probe.release.splice(0).forEach((go) => go());
	`);
	wait("location.pathname === '/build/'");
	wait(hidden);
	check('window.probe.hold = true;');

	click('/login/');
	wait(active);
	check("history.pushState(history.state, '', location.pathname); document.querySelector('.skip-link').click();");
	wait(hidden);

	check('window.probe.hold = true;');
	click('/products/');
	wait(active);
	check("dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));");
	check(`if (!${hidden}) throw Error('Bar stuck after returning from the page cache');`);

	console.log('Progress bar passed: shows while loading, advances, finishes, survives swaps and never sticks.');
} finally {
	browser('close');
}
