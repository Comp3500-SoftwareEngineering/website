import { expect, test } from 'bun:test';
import { hasStaffAccess } from '../src/lib/staff-access.ts';

const token = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
const claims = (role, { aal = 'aal2', methods = ['otp', 'totp'], where = 'app_metadata' } = {}) =>
	token({ aal, amr: methods.map((method) => ({ method })), [where]: { role } });

test('a staff or admin account that finished signing in has access', () => {
	expect(hasStaffAccess(claims('staff'))).toBe(true);
	expect(hasStaffAccess(claims('admin'))).toBe(true);
	expect(hasStaffAccess(claims('staff', { aal: 'aal1', methods: ['oauth'] }))).toBe(true);
});

test('a customer, a look-alike role or a self-set role does not', () => {
	for (const role of [undefined, 'customer', 'Staff', 'administrator', ['staff']]) expect(hasStaffAccess(claims(role)), String(role)).toBe(false);
	expect(hasStaffAccess(claims('staff', { where: 'user_metadata' }))).toBe(false);
});

test('a staff account that still owes the second factor does not', () => {
	expect(hasStaffAccess(claims('staff', { aal: 'aal1', methods: ['otp'] }))).toBe(false);
});

test('no token or a damaged one is no access, never an error', () => {
	for (const bad of [null, '', 'abc', 'a.b.c', `h.${Buffer.from('null').toString('base64url')}.s`]) expect(hasStaffAccess(bad), String(bad)).toBe(false);
});
