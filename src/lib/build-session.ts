import { deserialize, initialState, serialize, type BuildState } from './custom-build';
import type { BuildStorage } from './build-storage';

const SAVE_ERROR = 'Builds could not be saved. Keep this tab open and use Share before reloading.';

export class BuildSession {
	state = initialState();
	dirty = false;
	message = '';
	private saved: string | null | undefined;
	private pending = Promise.resolve(false);
	private revision = 0;
	readonly ready: Promise<boolean>;

	constructor(private storage: BuildStorage) {
		this.ready = this.refresh();
	}

	async refresh(canApply: () => boolean = () => true): Promise<boolean> {
		if (this.dirty || !canApply()) return false;
		const revision = ++this.revision;
		try {
			const raw = await this.storage.read();
			if (this.dirty || revision !== this.revision || !canApply()) return false;
			this.state = deserialize(raw);
			this.saved = raw;
			this.message = '';
			return true;
		} catch {
			if (!this.dirty && revision === this.revision && canApply()) this.message = 'Saved builds could not be read. Keep this tab open and use Share before reloading.';
			return false;
		}
	}

	save(state: BuildState): Promise<boolean> {
		this.revision += 1;
		this.state = state;
		this.dirty = true;
		this.message = 'Saving builds…';
		this.pending = this.pending.then(async () => {
			try {
				const raw = serialize(state);
				if (this.saved === undefined || !await this.storage.compareAndSet(this.saved, raw)) {
					this.message = 'Saved builds changed in another tab. Your edits are unsaved. Use Share to keep them before reloading.';
					return false;
				}
				this.saved = raw;
				if (this.state === state) {
					this.dirty = false;
					this.message = '';
				}
				return true;
			} catch {
				this.message = SAVE_ERROR;
				return false;
			}
		});
		return this.pending;
	}
}
