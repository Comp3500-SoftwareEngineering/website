// Property-based UI test: Bombadil clicks, types and navigates at random and checks these after every step.
// Run against a dev or preview server: bun run test:ui
import { always, eventually } from '@antithesishq/bombadil';
import { extract } from '@antithesishq/bombadil/browser';

export * from '@antithesishq/bombadil/browser/defaults';

const shown = (element: Element) => !element.closest('[hidden]') && element.getClientRects().length > 0;
const money = (text: string | null | undefined) => Number((text ?? '').replace(/[^\d]/g, '') || 0);
const text = (element: Element | null) => element?.textContent?.trim() ?? '';
const SITE = 'Comp3500-SoftwareEngineering';

// One snapshot of what the user can see; every property below reads only this.
const page = extract(({ document, window }) => {
	const count = document.querySelector('#result-count');
	const total = document.querySelector('#build-total');
	const h1s = [...document.querySelectorAll('h1')].filter(shown);
	const controls = [...document.querySelectorAll('button, summary, select, input:not([type=hidden]), a.btn-action, a.category-link, [data-part]')].filter(shown);
	return {
		path: window.location.pathname,
		title: document.title,
		h1: h1s.map(text),
		overflow: document.documentElement.scrollWidth > window.innerWidth,
		// Header nav marks exactly the link for the current page.
		navCurrent: [...document.querySelectorAll('header nav a[aria-current="page"]')].map((a) => a.getAttribute('href')),
		catalogue: count && {
			label: text(count),
			visible: [...document.querySelectorAll('[data-product]')].filter(shown).length,
			empty: shown(document.querySelector('#empty-results')!),
		},
		build: total && {
			total: money(total.textContent),
			summary: money(document.querySelector('#build-summary-total')?.textContent),
			lines: [...document.querySelectorAll('[data-slot] [data-line]')].reduce((sum, line) => sum + money(line.textContent), 0),
		},
		missingAlt: [...document.querySelectorAll('img')].filter((img) => shown(img) && !img.hasAttribute('alt')).length,
		// WCAG 2.5.8: interactive controls are at least 24 by 24 CSS pixels.
		smallTargets: controls.filter((el) => { const r = el.getBoundingClientRect(); return r.width < 24 || r.height < 24; }).map((el) => el.outerHTML.slice(0, 80)),
	};
});

export const noHorizontalOverflow = always(() => !page.current.overflow);

export const oneHeadingPerPage = always(() => page.current.h1.length === 1);

// Back and forward change the URL first and swap the page after it loads, so these two allow a short loading window.
const SETTLE: [number, 'seconds'] = [3, 'seconds'];

// After client-side navigation the tab title must describe the page, not the previous one.
const titleIsCurrent = () => {
	const { path, title, h1 } = page.current;
	if (path === '/') return title === SITE;
	if (path === '/build/') return title === `Custom build | ${SITE}`;
	return title === `${h1[0]} | ${SITE}`;
};
export const titleMatchesPage = always(eventually(titleIsCurrent).within(...SETTLE));

const navIsCurrent = () => {
	const { path, navCurrent } = page.current;
	const expected = ['/', '/products/', '/build/'].includes(path) ? [path] : [];
	return navCurrent.length === expected.length && navCurrent.every((href, i) => href === expected[i]);
};
export const navMarksCurrentPage = always(eventually(navIsCurrent).within(...SETTLE));

export const resultCountMatchesVisibleProducts = always(() => {
	const c = page.current.catalogue;
	return !c || (c.label === `Products: ${c.visible}` && c.empty === (c.visible === 0));
});

export const buildTotalIsSumOfLines = always(() => {
	const b = page.current.build;
	return !b || (b.total === b.lines && b.summary === b.total);
});

export const imagesHaveAlt = always(() => page.current.missingAlt === 0);

export const controlsAreLargeEnough = always(() => page.current.smallTargets.length === 0);
