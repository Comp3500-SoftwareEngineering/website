// Property-based UI test: Bombadil clicks, types and navigates at random and checks these after every step.
// Run against a dev or preview server: bun run test:ui
import { always } from '@antithesishq/bombadil';
import { extract } from '@antithesishq/bombadil/browser';

export * from '@antithesishq/bombadil/browser/defaults';

const shown = (element: Element) => !element.closest('[hidden]');
const money = (text: string | null | undefined) => Number((text ?? '').replace(/[^\d]/g, '') || 0);

const page = extract(({ document, window }) => {
	const count = document.querySelector('#result-count');
	const total = document.querySelector('#build-total');
	return {
		overflow: document.documentElement.scrollWidth > window.innerWidth,
		// Catalogue: the count label and empty state describe the products actually shown.
		catalogue: count && {
			label: count.textContent,
			visible: [...document.querySelectorAll('[data-product]')].filter(shown).length,
			empty: shown(document.querySelector('#empty-results')!),
		},
		// Builder: the total is the sum of the line totals.
		build: total && {
			total: money(total.textContent),
			lines: [...document.querySelectorAll('[data-slot] [data-line]')].reduce((sum, line) => sum + money(line.textContent), 0),
		},
		missingAlt: [...document.querySelectorAll('img')].filter((img) => shown(img) && !img.hasAttribute('alt')).length,
	};
});

export const noHorizontalOverflow = always(() => !page.current.overflow);

export const resultCountMatchesVisibleProducts = always(() => {
	const c = page.current.catalogue;
	return !c || (c.label === `Products: ${c.visible}` && c.empty === (c.visible === 0));
});

export const buildTotalIsSumOfLines = always(() => {
	const b = page.current.build;
	return !b || b.total === b.lines;
});

export const imagesHaveAlt = always(() => page.current.missingAlt === 0);
