import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createProgress, FADE_MS, TRICKLE_MS } from '../src/lib/progress-bar.ts';

function harness() {
	let now = 0;
	let nextId = 0;
	const pending = new Map();
	const frames = [];
	const progress = createProgress((value) => frames.push(value), {
		set: (run, ms) => {
			pending.set(++nextId, { run, at: now + ms });
			return nextId;
		},
		clear: (id) => pending.delete(id),
	});
	const advance = (ms) => {
		const end = now + ms;
		for (;;) {
			const due = [...pending].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
			if (!due) break;
			pending.delete(due[0]);
			now = due[1].at;
			due[1].run();
		}
		now = end;
	};
	return { progress, frames, advance, pending, last: () => frames.at(-1) };
}

test('nothing is drawn until a load starts', () => {
	const { progress, frames, pending } = harness();
	progress.done();
	progress.reset();
	assert.deepEqual(frames, []);
	assert.equal(pending.size, 0);
});

test('a load shows the bar at once and keeps moving forward', () => {
	const { progress, frames, advance, last } = harness();
	progress.start();
	assert.ok(last() > 0 && last() < 0.2);
	advance(TRICKLE_MS * 5);
	assert.equal(frames.length, 6);
	assert.deepEqual(frames, [...frames].sort((a, b) => a - b));
	assert.equal(new Set(frames).size, frames.length);
});

test('a load that never ends stays short of full', () => {
	const { progress, advance, last } = harness();
	progress.start();
	advance(TRICKLE_MS * 10_000);
	assert.ok(last() <= 0.9 && last() > 0.85, String(last()));
});

test('done fills the bar, then hides it and leaves no timer', () => {
	const { progress, advance, last, pending } = harness();
	progress.start();
	progress.done();
	assert.equal(last(), 1);
	advance(FADE_MS - 1);
	assert.equal(last(), 1);
	advance(1);
	assert.equal(last(), null);
	assert.equal(pending.size, 0);
});

test('a second done changes nothing', () => {
	const { progress, frames, advance } = harness();
	progress.start();
	progress.done();
	const count = frames.length;
	progress.done();
	assert.equal(frames.length, count);
	advance(FADE_MS);
	progress.done();
	assert.equal(frames.at(-1), null);
});

test('a new load during the fade is not hidden by the old one', () => {
	const { progress, frames, advance, last } = harness();
	progress.start();
	progress.done();
	progress.start();
	assert.deepEqual(frames.slice(-3), [1, null, 0.1], 'the old bar is cleared before the new one');
	advance(FADE_MS * 3);
	assert.ok(last() > 0 && last() < 1);
});

test('starting twice keeps one trickle', () => {
	const { progress, pending, frames, advance } = harness();
	progress.start();
	progress.start();
	assert.equal(pending.size, 1);
	const count = frames.length;
	advance(TRICKLE_MS);
	assert.equal(frames.length, count + 1);
});

test('reset hides at once and stops the timers', () => {
	const { progress, advance, last, pending, frames } = harness();
	progress.start();
	progress.reset();
	assert.equal(last(), null);
	assert.equal(pending.size, 0);
	const count = frames.length;
	advance(TRICKLE_MS * 3);
	assert.equal(frames.length, count);
});
