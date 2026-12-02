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

	browser('eval', `new Promise((resolve, reject) => {
		const begin = () => {
			const event = new Event('astro:before-preparation');
			event.signal = new AbortController().signal;
			document.dispatchEvent(event);
		};
		const width = () => document.querySelector('.page-progress').getBoundingClientRect().width;
		begin();
		document.dispatchEvent(new Event('astro:page-load'));
		setTimeout(() => {
			const full = width();
			begin();
			const restarted = width();
			dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
			if (full < innerWidth * 0.9) return reject(Error('Done did not fill the bar: ' + full));
			if (restarted > innerWidth / 2) return reject(Error('A new load starts from a full bar: ' + restarted));
			resolve();
		}, 200);
	})`);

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
