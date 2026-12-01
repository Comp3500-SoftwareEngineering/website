// @ts-check
import { defineConfig } from 'astro/config';
import UnoCSS from 'unocss/astro';
import { loadEnv } from 'vite';

// The browser talks to Supabase directly, so connect-src names that origin. Without the variable (no .env and no build variable), any *.supabase.co host is allowed.
const supabase = (() => { try { return new URL(loadEnv('production', '.', 'PUBLIC_').PUBLIC_SUPABASE_URL ?? '').origin; } catch { return 'https://*.supabase.co'; } })();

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
				`connect-src 'self' ${supabase}`,
				"img-src 'self' data:",
				"font-src 'self'",
				"object-src 'none'",
				"base-uri 'self'",
				"form-action 'self'",
			],
		},
	},
});
