import assert from 'node:assert/strict';
import { test } from 'node:test';
import { supabaseSecondFactor } from '../src/lib/supabase-mfa.ts';

function fakeMfa({ factors = [], verifyError = null, enrollError = null } = {}) {
	const calls = [];
	const record = (name, args, result) => { calls.push([name, args]); return Promise.resolve(result); };
	return {
		calls,
		listFactors: () => record('listFactors', undefined, { data: { all: factors, totp: factors.filter((f) => f.status === 'verified' && f.factor_type === 'totp') }, error: null }),
		unenroll: (args) => record('unenroll', args, { data: { id: args.factorId }, error: null }),
		enroll: (args) => record('enroll', args, enrollError ? { data: null, error: enrollError } : { data: { id: 'new-factor', type: 'totp', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg/>', secret: 'ABCDEFGH', uri: 'otpauth://totp/x?secret=ABCDEFGH' } }, error: null }),
		challenge: (args) => record('challenge', args, { data: { id: 'challenge-1' }, error: null }),
		verify: (args) => record('verify', args, verifyError ? { data: null, error: verifyError } : { data: { access_token: 't' }, error: null }),
	};
}

const names = (mfa) => mfa.calls.map(([name]) => name);

test('a user with no authenticator is enrolled and then verifies against the new factor', async () => {
	const mfa = fakeMfa();
	const factor = await supabaseSecondFactor(mfa);
	assert.deepEqual(factor.setup, { secret: 'ABCDEFGH', uri: 'otpauth://totp/x?secret=ABCDEFGH', qrCode: 'data:image/svg+xml;utf-8,<svg/>' });
	assert.deepEqual(names(mfa), ['listFactors', 'enroll']);
	assert.deepEqual(mfa.calls[1][1], { factorType: 'totp' });

	await factor.verify('123456');
	assert.deepEqual(names(mfa), ['listFactors', 'enroll', 'challenge', 'verify']);
	assert.deepEqual(mfa.calls[2][1], { factorId: 'new-factor' });
	assert.deepEqual(mfa.calls[3][1], { factorId: 'new-factor', challengeId: 'challenge-1', code: '123456' });
});

test('abandoned enrolments are removed first and verified factors are never touched', async () => {
	const mfa = fakeMfa({ factors: [
		{ id: 'old-1', factor_type: 'totp', status: 'unverified' },
		{ id: 'old-2', factor_type: 'totp', status: 'unverified' },
		{ id: 'phone', factor_type: 'phone', status: 'verified' },
	] });
	await supabaseSecondFactor(mfa);
	assert.deepEqual(mfa.calls.filter(([name]) => name === 'unenroll').map(([, args]) => args.factorId), ['old-1', 'old-2']);
	assert.deepEqual(names(mfa).slice(-1), ['enroll']);
});

test('a user who already has a verified authenticator only verifies', async () => {
	const mfa = fakeMfa({ factors: [{ id: 'mine', factor_type: 'totp', status: 'verified' }] });
	const factor = await supabaseSecondFactor(mfa);
	assert.equal(factor.setup, undefined);
	assert.deepEqual(names(mfa), ['listFactors']);
	await factor.verify('654321');
	assert.deepEqual(mfa.calls.at(-1)[1], { factorId: 'mine', challengeId: 'challenge-1', code: '654321' });
});

test('only a verified authenticator skips enrolment', async () => {
	const unverifiedOnly = fakeMfa({ factors: [{ id: 'half', factor_type: 'totp', status: 'unverified' }] });
	assert.ok((await supabaseSecondFactor(unverifiedOnly)).setup, 'an unfinished enrolment does not count');
});

test('errors reach the caller instead of being swallowed', async () => {
	await assert.rejects(supabaseSecondFactor(fakeMfa({ enrollError: new Error('enroll failed') })), /enroll failed/);
	const factor = await supabaseSecondFactor(fakeMfa({ verifyError: new Error('bad code') }));
	await assert.rejects(factor.verify('000000'), /bad code/);
	const broken = { ...fakeMfa(), listFactors: async () => ({ data: null, error: new Error('network') }) };
	await assert.rejects(supabaseSecondFactor(broken), /network/);
});
