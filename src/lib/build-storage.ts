import { STORAGE_KEY } from './custom-build';

export interface BuildStorage {
	read(): Promise<string | null>;
	compareAndSet(expected: string | null, raw: string): Promise<boolean>;
}

/** IndexedDB owns the saved value; localStorage is only a migration source and change notification. */
export function indexedBuildStorage(
	legacy: () => Pick<Storage, 'getItem' | 'setItem'>,
	factory: () => IDBFactory = () => indexedDB,
): BuildStorage {
	const transaction = (write?: { expected: string | null; raw: string }) => new Promise<{ raw: string | null; saved: boolean }>((resolve, reject) => {
		const open = factory().open(STORAGE_KEY, 1);
		open.onupgradeneeded = () => open.result.createObjectStore('builds');
		open.onerror = () => reject(open.error);
		open.onsuccess = () => {
			const db = open.result;
			const tx = db.transaction('builds', 'readwrite');
			const store = tx.objectStore('builds');
			const request = store.get(STORAGE_KEY);
			let result = { raw: null as string | null, saved: false };
			let failure: unknown;
			request.onsuccess = () => {
				try {
					const current: unknown = request.result === undefined ? legacy().getItem(STORAGE_KEY) : request.result;
					if (current !== null && typeof current !== 'string') throw new Error('Invalid saved build data');
					result.raw = current;
					if (request.result === undefined) store.put(current, STORAGE_KEY);
					if (write && current === write.expected) {
						store.put(write.raw, STORAGE_KEY);
						result = { raw: write.raw, saved: true };
					}
				} catch (error) {
					failure = error;
					tx.abort();
				}
			};
			tx.onabort = () => { db.close(); reject(failure ?? tx.error); };
			tx.oncomplete = () => { db.close(); resolve(result); };
		};
	});
	return {
		read: async () => (await transaction()).raw,
		compareAndSet: async (expected, raw) => {
			const result = await transaction({ expected, raw });
			if (result.saved) {
				// A failed notification must not turn a committed save into a reported failure.
				try { legacy().setItem(STORAGE_KEY, raw); } catch { /* IndexedDB already committed. */ }
			}
			return result.saved;
		},
	};
}
