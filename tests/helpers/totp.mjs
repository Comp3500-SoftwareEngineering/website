import { createHmac } from 'node:crypto';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Decode(text) {
	let bits = '';
	for (const char of text.replace(/=+$/, '').toUpperCase()) {
		const value = alphabet.indexOf(char);
		if (value === -1) throw new Error(`not base32: ${char}`);
		bits += value.toString(2).padStart(5, '0');
	}
	const bytes = [];
	for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(Number.parseInt(bits.slice(i, i + 8), 2));
	return Buffer.from(bytes);
}

export function hotp(secret, counter, digits = 6) {
	const message = Buffer.alloc(8);
	message.writeBigUInt64BE(BigInt(counter));
	const sum = createHmac('sha1', secret).update(message).digest();
	const offset = sum[sum.length - 1] & 0x0f;
	const value = sum.readUInt32BE(offset) & 0x7fffffff;
	return String(value % 10 ** digits).padStart(digits, '0');
}

export function totp(secretBase32, { now = Date.now(), steps = 0, digits = 6 } = {}) {
	return hotp(base32Decode(secretBase32), Math.floor(now / 1000 / 30) + steps, digits);
}
