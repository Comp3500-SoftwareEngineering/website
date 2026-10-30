import { defineConfig, presetWind3 } from 'unocss';

export default defineConfig({
	presets: [presetWind3()],
	theme: {
		colors: {
			ink: 'var(--color-ink)',
			paper: 'var(--color-paper)',
			surface: 'var(--color-surface)',
			raised: 'var(--color-surface-raised)',
			accent: 'var(--color-accent)',
			line: 'var(--color-line)',
			muted: 'var(--color-muted)',
			accentInk: 'var(--color-accent-ink)',
			photo: 'var(--color-photo)',
			photoInk: 'var(--color-photo-ink)',
			controlLine: 'var(--color-control-line)',
		},
	},
	shortcuts: {
		shell: 'mx-auto w-full max-w-[1280px] px-4 sm:px-6',
		label: 'font-mono text-[10px] uppercase tracking-[0.16em] text-muted',
	},
});
