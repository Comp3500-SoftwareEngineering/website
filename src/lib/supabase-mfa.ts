import type { SupabaseClient } from '@supabase/supabase-js';
import type { SecondFactor } from './mfa';

type Mfa = SupabaseClient['auth']['mfa'];

export async function supabaseSecondFactor(mfa: Mfa): Promise<SecondFactor> {
	const { data, error } = await mfa.listFactors();
	if (error) throw error;
	const verified = data.totp[0];
	if (verified) return { verify: (code) => verifyWith(mfa, verified.id, code) };

	for (const factor of data.all) {
		if (factor.factor_type === 'totp' && factor.status === 'unverified') {
			const removed = await mfa.unenroll({ factorId: factor.id });
			if (removed.error) throw removed.error;
		}
	}
	const enrolled = await mfa.enroll({ factorType: 'totp' });
	if (enrolled.error) throw enrolled.error;
	const { id, totp } = enrolled.data;
	return {
		setup: { secret: totp.secret, uri: totp.uri, qrCode: totp.qr_code },
		verify: (code) => verifyWith(mfa, id, code),
	};
}

async function verifyWith(mfa: Mfa, factorId: string, code: string): Promise<void> {
	const challenge = await mfa.challenge({ factorId });
	if (challenge.error) throw challenge.error;
	const result = await mfa.verify({ factorId, challengeId: challenge.data.id, code });
	if (result.error) throw result.error;
}
