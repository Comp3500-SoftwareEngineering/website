import assert from 'node:assert/strict';
import { test } from 'node:test';
import { methodNames, needsSecondFactor } from '../src/lib/mfa.ts';

test('which sign-ins still owe a second factor', () => {
	const cases = [
		['email link with a verified authenticator', 'aal2', ['totp', 'otp'], false],
		['aal3 is at least as strong', 'aal3', ['totp'], false],
		['Google alone', 'aal1', ['oauth'], false],
		['email link only', 'aal1', ['otp'], true],
		['password only', 'aal1', ['password'], true],
		['Google mixed with an email link counts as an email login', 'aal1', ['oauth', 'otp'], true],
		['an unknown method is not trusted', 'aal1', ['something-new'], true],
		['no methods reported', 'aal1', [], true],
		['no level and no methods', null, [], true],
		['a level that is not reported', undefined, ['oauth', 'oauth'], false],
	];
	for (const [name, level, methods, want] of cases) {
		assert.equal(needsSecondFactor(level, methods), want, name);
	}
});

test('method names are read from both shapes of the amr claim', () => {
	assert.deepEqual(methodNames([{ method: 'otp', timestamp: 1 }, 'totp']), ['otp', 'totp']);
	assert.deepEqual(methodNames([]), []);
	assert.deepEqual(methodNames(undefined), []);
	assert.deepEqual(methodNames(null), []);
});
