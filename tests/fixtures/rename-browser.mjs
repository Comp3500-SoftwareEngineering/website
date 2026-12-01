import { indexedBuildStorage } from '../../src/lib/build-storage.ts';
import { STORAGE_KEY, activeBuild, deserialize, renameBuild, serialize } from '../../src/lib/custom-build.ts';

const storage = indexedBuildStorage(() => localStorage);

async function save(name, adapter) {
	const raw = await adapter.read();
	if (!await adapter.compareAndSet(raw, serialize(renameBuild(deserialize(raw), name)))) throw new Error('Test writer was stale');
}

// Controlled notification delivery keeps the editor focused.
export async function publish(name) {
	await save(name, storage);
	const observer = new BroadcastChannel(STORAGE_KEY);
	const sender = new BroadcastChannel(STORAGE_KEY);
	await new Promise((resolve) => { observer.onmessage = resolve; sender.postMessage(null); });
	observer.close();
	sender.close();
}

export async function publishOnStorageClear(name) {
	if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) throw new Error('Storage clear requires a local preview');
	const quietStorage = indexedBuildStorage(() => ({ getItem: (key) => localStorage.getItem(key), setItem() {} }));
	await save(name, quietStorage);
	if (!localStorage.getItem(STORAGE_KEY)) throw new Error('Expected a mirrored build before clearing storage');
	const frame = document.createElement('iframe');
	frame.hidden = true;
	document.body.append(frame);
	try {
		// Clearing from another document emits a native event with a null key.
		frame.contentWindow.localStorage.clear();
	} finally {
		frame.remove();
	}
}

export async function savedName() {
	return activeBuild(deserialize(await storage.read())).name;
}
