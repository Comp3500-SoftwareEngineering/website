import { defineConfig, presetWind4 } from 'unocss';
import { presetDaisy } from '@ameinhardt/unocss-preset-daisy';

export default defineConfig({
	// Newer daisyUI releases currently fail in the community preset's CSS parser.
	presets: [presetDaisy({ themes: ['light'] }), presetWind4()],
	separators: [':'],
	theme: {
		colors: {
			ink: 'var(--color-ink)',
			paper: 'var(--color-paper)',
			surface: 'var(--color-surface)',
			raised: 'var(--color-surface-raised)',
			accent: 'var(--color-accent)',
			muted: 'var(--color-muted)',
			accentInk: 'var(--color-accent-ink)',
			photo: 'var(--color-photo)',
			photoInk: 'var(--color-photo-ink)',
		},
	},
	shortcuts: {
		shell: 'mx-auto w-full max-w-[1280px] px-4 sm:px-6',
		'color-base': 'text-ink',
		'color-secondary': 'text-muted',
		'color-active': 'text-accent',
		'bg-base': 'bg-paper',
		'bg-secondary': 'bg-surface',
		'btn-action': 'btn btn-ghost min-h-11 text-sm',
		'z-control': 'z-2',
		'section-heading': 'm-0 text-xl font-650 tracking-tight sm:text-2xl',
		'catalogue-grid': 'grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-y-8 lg:grid-cols-4 lg:gap-x-6',
		'catalogue-list': 'flex flex-col',
		'product-meta': 'm-0 text-xs font-mono tabular-nums text-muted',
	},
});
