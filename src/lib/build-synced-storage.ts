import type { BuildStorage } from './build-storage';
import { UnauthorizedError } from './build-server-storage';

export function syncedBuildStorage(local: BuildStorage, server: BuildStorage): BuildStorage {
	const mirrorBestEffort = async (raw: string) => {
		try {
			const current = await local.read();
			if (current !== raw) await local.compareAndSet(current, raw);
		} catch {
			return;
		}
	};

	return {
		async read() {
			const remote = await server.read();
			if (remote !== null) {
				await mirrorBestEffort(remote);
				return remote;
			}
			const own = await local.read();
			if (own === null) return null;
			if (await server.compareAndSet(null, own)) return own;
			return server.read();
		},

		async compareAndSet(expected, raw) {
			if (!(await server.compareAndSet(expected, raw))) return false;
			await mirrorBestEffort(raw);
			return true;
		},
	};
}

export function signedInOrLocal(local: BuildStorage, synced: BuildStorage | undefined, signedIn: () => Promise<boolean>): BuildStorage {
	let active = local;
	return {
		async read() {
			if (synced && (await signedIn())) {
				try {
					active = synced;
					return await synced.read();
				} catch (error) {
					if (!(error instanceof UnauthorizedError)) throw error;
				}
			}
			active = local;
			return local.read();
		},
		compareAndSet: (expected, raw) => active.compareAndSet(expected, raw),
	};
}
