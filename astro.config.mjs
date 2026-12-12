// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import { loadEnv } from 'vite';

const env = loadEnv('production', '.', 'PUBLIC_');
/** @param {string | undefined} value */
const originOf = (value) => { try { return new URL(value ?? '').origin; } catch { return undefined; } };
const mediaSources = originOf(env.PUBLIC_API_URL);
const connectSources = [originOf(env.PUBLIC_SUPABASE_URL) ?? 'https://*.supabase.co', originOf(env.PUBLIC_API_URL), originOf(env.PUBLIC_DEV_ISSUER_URL)].filter(Boolean);

export default defineConfig({
	site: 'https://store.4realcomputer.com',
	vite: { plugins: [tailwindcss()] },
	devToolbar: { enabled: false },
	// public/_redirects handles Cloudflare requests. This also covers local Astro builds.
	redirects: { '/ac-prototype': '/' },
	markdown: { syntaxHighlight: false },
	security: {
		csp: {
			directives: [
				"default-src 'self'",
				`connect-src 'self' ${connectSources.join(' ')}`,
				`img-src 'self' data:${mediaSources ? ` blob: ${mediaSources}` : ''}`,
				"font-src 'self'",
				"object-src 'none'",
				"base-uri 'self'",
				"form-action 'self'",
			],
		},
	},
});
