import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browserSession } from './helpers/browser.mjs';

const browser = browserSession(process.env.BROWSER_SESSION ?? `storefront-compliance-${process.pid}`);
const baseUrl = process.env.TEST_URL ?? 'http://localhost:4399';
const contact = 'mailto:admin@4realcomputer.com';
const evidence = mkdtempSync(join(tmpdir(), 'storefront-compliance-evidence-'));
const routes = {
	'/about/': 'About the Project',
	'/privacy/': 'Privacy Policy',
	'/terms/': 'Terms of Use',
	'/cookie-storage/': 'Cookie and Storage Policy',
	'/licenses/': 'Third-party Licenses',
};
const capture = (name) => {
	const path = join(evidence, `${name}.png`);
	browser('screenshot', path);
	assert.ok(existsSync(path), `Missing screenshot: ${path}`);
};

for (const [path, title] of Object.entries(routes)) {
	const response = await fetch(new URL(path, baseUrl), { redirect: 'error' });
	assert.equal(response.status, 200, path);
	assert.ok((await response.text()).includes(`>${title}</h1>`), path);
}
const notices = await fetch(new URL('/third-party-notices.txt', baseUrl));
assert.equal(notices.status, 200);
assert.match(await notices.text(), /SIL OPEN FONT LICENSE/);

browser('open', `${baseUrl}/about/`);
browser('wait', '--fn', "document.readyState === 'complete'");
assert.match(browser('get', 'title'), /About the Project/);
browser('snapshot', '-i');
browser('eval', 'window.complianceTimeOrigin = performance.timeOrigin');
browser('press', 'Tab');
browser('wait', '--fn', "document.activeElement.matches('.skip-link')");
browser('press', 'Enter');
browser('wait', '--fn', "document.activeElement.matches('main#top')");
browser('press', 'Tab');
browser('wait', '--fn', "document.activeElement.textContent === 'Browse PC components'");
for (const label of ['plan a PC build', 'Home', 'Components', 'Build', ...Object.values(routes), 'Contact Us']) {
	browser('press', 'Tab');
	browser('wait', '--fn', `document.activeElement.textContent === ${JSON.stringify(label)} && document.activeElement.matches(':focus-visible')`);
}
browser('wait', '--fn', `(() => {
	const link = document.activeElement;
	const style = getComputedStyle(link);
	const rect = link.getBoundingClientRect();
	return style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= 2
		&& rect.top >= 0 && rect.bottom <= innerHeight;
})()`);
assert.equal(browser('get', 'attr', 'footer a:focus', 'href').trim(), contact);
capture('desktop-contact-focus');

for (const [width, device] of [[1440, 'desktop'], [390, 'mobile'], [320, 'narrow']]) {
	browser('set', 'viewport', String(width), '950');
	for (const [path, title] of Object.entries(routes)) {
		const selector = `footer a[href="${path}"]`;
		browser('click', selector);
		browser('wait', '--fn', `location.pathname === ${JSON.stringify(path)} && document.querySelector('h1')?.textContent === ${JSON.stringify(title)}`);
		assert.ok(browser('snapshot', '-i').includes(`"${title}"`), `Missing accessible link: ${title}`);
		browser('wait', '--fn', `(() => {
			const current = document.querySelector('footer nav[aria-label="Project information"] [aria-current="page"]');
			const elements = document.querySelectorAll('article, article a, footer nav a');
			return current?.pathname === ${JSON.stringify(path)}
				&& window.complianceTimeOrigin === performance.timeOrigin
				&& [...elements].every((el) => {
					const rect = el.getBoundingClientRect();
					return rect.left >= 0 && rect.right <= document.documentElement.clientWidth + 1;
				});
		})()`);
		if (path === '/privacy/') {
			assert.equal(browser('get', 'text', `article a[href="${contact}"]`).trim(), 'admin@4realcomputer.com');
			assert.match(browser('get', 'text', 'article'), /Supabase Auth stores the authenticator enrolment/);
			assert.match(browser('get', 'text', 'article'), /Clear synced builds/);
		}
		if (path === '/about/' || path === '/terms/') {
			const text = browser('get', 'text', 'article');
			assert.doesNotMatch(text, /does not take orders/);
			assert.match(text, /No payment is taken/);
		}
		if (path === '/privacy/') {
			assert.match(browser('get', 'text', 'article'), /orders stay after you clear synced builds/i);
		}
		if (path === '/cookie-storage/') {
			assert.match(browser('get', 'text', 'article'), /sessionStorage/);
			assert.match(browser('get', 'text', 'article'), /Supabase Auth stores the authenticator enrolment/);
		}
		if (device !== 'narrow' && ['/about/', '/privacy/', '/cookie-storage/'].includes(path)) {
			capture(`${device}-${path.split('/')[1]}`);
		}
	}
	if (device !== 'narrow') {
		browser('scrollintoview', 'footer');
		capture(`${device}-footer`);
	}
}

browser('open', `${baseUrl}/products/?category=graphics`);
browser('wait', '--fn', "document.querySelector('#result-count')?.textContent === 'Products: 4'");
assert.match(browser('get', 'text', 'main'), /Prices are indicative project data/);
browser('wait', '--fn', `document.querySelector('img[src$="radeon-rx-7600-xt.webp"]')?.alt.includes('Sapphire PULSE')
	&& document.querySelector('img[src$="rtx4070-super-angle.webp"]')?.getAttribute('alt') === ''`);
console.log(`Information pages, footer navigation, keyboard skip link, reflow, and catalogue image text passed. Evidence: ${evidence}`);
