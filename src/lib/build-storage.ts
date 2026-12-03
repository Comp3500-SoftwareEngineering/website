import { STORAGE_KEY } from './custom-build';

export interface BuildStorage {
	read(): Promise<string | null>;
	compareAndSet(expected: string | null, raw: string): Promise<boolean>;
}

export interface LocalBuildStorage extends BuildStorage {
	claim(account: string): Promise<boolean>;
}

const OWNER_KEY = `${STORAGE_KEY}.owner`;

export function indexedBuildStorage(
	legacy: () => Pick<Storage, 'getItem' | 'setItem'>,
	factory: () => IDBFactory = () => indexedDB,
): LocalBuildStorage {
	const transaction = (write?: { expected: string | null; raw: string }, account?: string) => new Promise<{ raw: string | null; saved: boolean; owned: boolean }>((resolve, reject) => {
		const open = factory().open(STORAGE_KEY, 1);
		open.onupgradeneeded = () => open.result.createObjectStore('builds');
		open.onerror = () => reject(open.error);
		open.onsuccess = () => {
			const db = open.result;
			const tx = db.transaction('builds', 'readwrite');
			const store = tx.objectStore('builds');
			const request = store.get(STORAGE_KEY);
			let result = { raw: null as string | null, saved: false, owned: false };
			let failure: unknown;
			request.onsuccess = () => {
				try {
					const current: unknown = request.result === undefined ? legacy().getItem(STORAGE_KEY) : request.result;
					if (current !== null && typeof current !== 'string') throw new Error('Invalid saved build data');
					result.raw = current;
					if (request.result === undefined) store.put(current, STORAGE_KEY);
					if (write && current === write.expected) {
						store.put(write.raw, STORAGE_KEY);
						result = { ...result, raw: write.raw, saved: true };
					}
					if (account !== undefined) {
						const owner = store.get(OWNER_KEY);
						owner.onsuccess = () => {
							if (owner.result === undefined) store.put(account, OWNER_KEY);
							result.owned = owner.result === undefined || owner.result === account;
						};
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
	const mirrorBestEffort = (raw: string) => {
		try { legacy().setItem(STORAGE_KEY, raw); } catch { return; }
	};
	return {
		claim: async (account) => (await transaction(undefined, account)).owned,
		read: async () => (await transaction()).raw,
		compareAndSet: async (expected, raw) => {
			const result = await transaction({ expected, raw });
			if (result.saved) mirrorBestEffort(raw);
			return result.saved;
		},
	};
}
