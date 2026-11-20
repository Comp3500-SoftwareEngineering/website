import { STORAGE_KEY, deserialize, initialState, serialize, type BuildState } from './custom-build';

const SAVE_ERROR = 'Builds could not be saved. Keep this tab open and use Share before reloading.';

export class BuildSession {
	state = initialState();
	dirty = false;
	message = '';
	private saved: string | null | undefined;

	constructor(
		private storage: () => Pick<Storage, 'getItem' | 'setItem'>,
		private locks: Pick<LockManager, 'request'> | undefined,
	) {
		this.refresh();
	}

	refresh(): void {
		if (this.dirty) return;
		try {
			const raw = this.storage().getItem(STORAGE_KEY);
			this.state = deserialize(raw);
			this.saved = raw;
			this.message = '';
		} catch {
			this.message = 'Saved builds could not be read. Keep this tab open and use Share before reloading.';
		}
	}

	async save(state: BuildState): Promise<boolean> {
		this.state = state;
		this.dirty = true;
		this.message = 'Saving builds…';
		try {
			// ponytail: no Web Locks on plain-HTTP LAN previews, so the stale check runs unlocked there; a same-instant write from another tab can still win
			const exclusive = <T>(work: () => Promise<T>) => (this.locks ? this.locks.request(STORAGE_KEY, work) : work());
			return await exclusive(async () => {
				const storage = this.storage();
				if (this.saved === undefined || storage.getItem(STORAGE_KEY) !== this.saved) {
					this.message = 'Saved builds changed in another tab. Your edits are unsaved. Use Share to keep them before reloading.';
					return false;
				}
				const raw = serialize(state);
				storage.setItem(STORAGE_KEY, raw);
				this.saved = raw;
				if (this.state === state) {
					this.dirty = false;
					this.message = '';
				}
				return true;
			});
		} catch {
			this.message = SAVE_ERROR;
			return false;
		}
	}
}
