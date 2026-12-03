export const memoryBuildStorage = () => ({
	raw: null,
	owner: undefined,
	async claim(account) { return (this.owner ??= account) === account; },
	async read() { return this.raw; },
	async compareAndSet(expected, raw) {
		if (this.raw !== expected) return false;
		this.raw = raw;
		return true;
	},
});
