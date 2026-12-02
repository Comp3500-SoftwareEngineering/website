import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	MAX_QUANTITY, activeBuild, buildTotal, decodeShare, deserialize, encodeShare,
	initialState, restoreShared, serialize, slotParts, slots,
} from '../src/lib/custom-build.ts';
import { productSlug } from '../src/data/products.ts';

const choices = slots.map((slot) => [undefined, ...slotParts(slot.id).map(productSlug)]);

function* everyBuild() {
	const pick = new Array(slots.length).fill(0);
	while (true) {
		const parts = {};
		slots.forEach((slot, i) => { if (choices[i][pick[i]]) parts[slot.id] = { slug: choices[i][pick[i]], quantity: 1 }; });
		yield parts;
		let i = 0;
		while (i < pick.length && ++pick[i] === choices[i].length) pick[i++] = 0;
		if (i === pick.length) return;
	}
}

function* everyQuantity() {
	const full = Object.fromEntries(slots.map((slot, i) => [slot.id, { slug: choices[i][1], quantity: 1 }]));
	for (const [i, slot] of slots.entries()) {
		for (const slug of choices[i].slice(1)) {
			for (let quantity = 1; quantity <= MAX_QUANTITY; quantity += 1) yield { ...full, [slot.id]: { slug, quantity } };
		}
	}
}

const same = (left, right) => slots.every((slot) => left[slot.id]?.slug === right[slot.id]?.slug && left[slot.id]?.quantity === right[slot.id]?.quantity);
const describe = (parts) => slots.filter((slot) => parts[slot.id]).map((slot) => `${slot.id}=${parts[slot.id].slug}×${parts[slot.id].quantity}`).join(', ') || 'empty build';

function check(parts) {
	const build = { id: '1', name: 'Build 1', parts };
	const link = new URL(`https://example.test/build/?${encodeShare(build)}`);
	const decoded = decodeShare(link.search);
	const empty = Object.keys(parts).length === 0;
	if (empty) return decoded === undefined || `empty build produced a link that restores ${describe(decoded)}`;
	if (!decoded) return `link for ${describe(parts)} restores nothing`;
	const opened = activeBuild(restoreShared(initialState(), decoded));
	if (!same(opened.parts, parts) || buildTotal(opened) !== buildTotal(build)) return `link for ${describe(parts)} opens ${describe(opened.parts)}`;
	const reloaded = activeBuild(deserialize(serialize({ activeId: '1', builds: [build] })));
	if (!same(reloaded.parts, parts)) return `saved ${describe(parts)} reloads as ${describe(reloaded.parts)}`;
	return true;
}

for (const [name, cases, minimum] of [['every part combination', everyBuild, 5 ** 8], ['every quantity', everyQuantity, 8 * 4 * 9]]) {
	test(`share links and saved builds restore exactly (${name})`, { timeout: 60_000 }, () => {
		let count = 0;
		for (const parts of cases()) {
			count += 1;
			const result = check(parts);
			if (result !== true) assert.fail(result);
		}
		assert.ok(count >= minimum, `only ${count} cases`);
	});
}
