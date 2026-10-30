import { defineConfig, presetWind3 } from 'unocss';

export default defineConfig({
	presets: [presetWind3()],
	theme: {
		colors: {
			ink: 'var(--ink)',
			paper: 'var(--paper)',
			blue: 'var(--blue)',
			line: 'var(--line)',
			muted: 'var(--muted)',
			accentInk: 'var(--accent-ink)',
		},
	},
	shortcuts: {
		shell: 'mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-10',
		label: 'font-mono text-[10px] uppercase tracking-[0.16em] text-muted',
	},
});
