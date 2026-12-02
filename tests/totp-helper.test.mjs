import assert from 'node:assert/strict';
import { test } from 'node:test';
import { base32Decode, hotp, totp } from './helpers/totp.mjs';

const secret = Buffer.from('12345678901234567890');
const secretBase32 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

test('base32 decoding matches the RFC test secret', () => {
	assert.deepEqual(base32Decode(secretBase32), secret);
	assert.deepEqual(base32Decode(secretBase32.toLowerCase()), secret);
	assert.throws(() => base32Decode('NOT*BASE32'), /not base32/);
});

test('HOTP matches RFC 4226', () => {
	const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
	expected.forEach((code, counter) => assert.equal(hotp(secret, counter), code, `counter ${counter}`));
});

test('TOTP matches RFC 6238', () => {
	const vectors = { 59: '94287082', 1111111109: '07081804', 1111111111: '14050471', 1234567890: '89005924', 2000000000: '69279037', 20000000000: '65353130' };
	for (const [unix, code] of Object.entries(vectors)) {
		assert.equal(totp(secretBase32, { now: Number(unix) * 1000, digits: 8 }), code, `time ${unix}`);
	}
});

test('steps move the code by whole 30 second windows', () => {
	const now = 1_700_000_000_000;
	assert.notEqual(totp(secretBase32, { now }), totp(secretBase32, { now, steps: 1 }));
	assert.equal(totp(secretBase32, { now: now + 30_000 }), totp(secretBase32, { now, steps: 1 }));
});
