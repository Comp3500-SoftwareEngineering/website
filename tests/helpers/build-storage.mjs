export const memoryBuildStorage = () => ({
	raw: null,
	async read() { return this.raw; },
	async compareAndSet(expected, raw) {
		if (this.raw !== expected) return false;
		this.raw = raw;
		return true;
	},
});
