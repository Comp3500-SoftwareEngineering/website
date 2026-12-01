// @ts-check
import { defineConfig } from 'astro/config';
import UnoCSS from 'unocss/astro';

// https://astro.build/config
export default defineConfig({
	integrations: [UnoCSS()],
	// The dev toolbar overlays the page and makes the browser tests' clicks fail on `astro dev`.
	devToolbar: { enabled: false },
});
