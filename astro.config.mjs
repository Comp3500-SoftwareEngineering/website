// @ts-check
import { defineConfig } from 'astro/config';
import UnoCSS from 'unocss/astro';
import { loadEnv } from 'vite';

const env = loadEnv('production', '.', 'PUBLIC_');
/** @param {string | undefined} value */
const originOf = (value) => { try { return new URL(value ?? '').origin; } catch { return undefined; } };
const connectSources = [originOf(env.PUBLIC_SUPABASE_URL) ?? 'https://*.supabase.co', originOf(env.PUBLIC_API_URL), originOf(env.PUBLIC_DEV_ISSUER_URL)].filter(Boolean);

// https://astro.build/config
export default defineConfig({
	integrations: [UnoCSS()],
	// The dev toolbar overlays the page and makes the browser tests' clicks fail on `astro dev`.
	devToolbar: { enabled: false },
	// Astro hashes the inline scripts and styles it emits, so no 'unsafe-inline' is needed.
	security: {
		csp: {
			directives: [
				"default-src 'self'",
				`connect-src 'self' ${connectSources.join(' ')}`,
				"img-src 'self' data:",
				"font-src 'self'",
				"object-src 'none'",
				"base-uri 'self'",
				"form-action 'self'",
			],
		},
	},
});
