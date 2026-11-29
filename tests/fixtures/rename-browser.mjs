import { indexedBuildStorage } from '../../src/lib/build-storage.ts';
import { STORAGE_KEY, activeBuild, deserialize, renameBuild, serialize } from '../../src/lib/custom-build.ts';

const storage = indexedBuildStorage(() => localStorage);

// Controlled storage delivery leaves the real editor focused, unlike switching browser tabs.
export async function publish(name) {
	const raw = await storage.read();
	if (!await storage.compareAndSet(raw, serialize(renameBuild(deserialize(raw), name)))) throw new Error('Test writer was stale');
	const observer = new BroadcastChannel(STORAGE_KEY);
	const sender = new BroadcastChannel(STORAGE_KEY);
	await new Promise((resolve) => { observer.onmessage = resolve; sender.postMessage(null); });
	observer.close();
	sender.close();
}

export async function savedName() {
	return activeBuild(deserialize(await storage.read())).name;
}
