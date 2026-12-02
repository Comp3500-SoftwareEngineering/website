export const TRICKLE_MS = 200;
export const FADE_MS = 300;

const FIRST = 0.1;
const CEILING = 0.9;
const STEP = 0.12;

export interface Timers {
	set(run: () => void, ms: number): number;
	clear(id: number): void;
}

export function createProgress(render: (value: number | null) => void, timers: Timers) {
	let value: number | null = null;
	let timer = 0;
	let loading = false;

	const draw = (next: number | null) => {
		value = next;
		render(next);
	};
	const schedule = (run: () => void, ms: number) => {
		timers.clear(timer);
		timer = timers.set(run, ms);
	};
	const trickle = () => {
		draw(value! + (CEILING - value!) * STEP);
		schedule(trickle, TRICKLE_MS);
	};

	return {
		start() {
			if (loading) return;
			loading = true;
			if (value !== null) draw(null);
			draw(FIRST);
			schedule(trickle, TRICKLE_MS);
		},
		done() {
			if (!loading) return;
			loading = false;
			draw(1);
			schedule(() => draw(null), FADE_MS);
		},
		reset() {
			loading = false;
			timers.clear(timer);
			if (value !== null) draw(null);
		},
	};
}
