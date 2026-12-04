import type { BuildStorage, LocalBuildStorage } from './build-storage';
import { UnauthorizedError, type ServerBuildStorage } from './build-server-storage';

export function syncedBuildStorage(local: LocalBuildStorage, server: ServerBuildStorage): BuildStorage {
	const ownsLocal = async (account: string | undefined) => account !== undefined && local.claim(account);
	const mirrorBestEffort = async (raw: string, account: string | undefined) => {
		try {
			if (!(await ownsLocal(account))) return;
			const current = await local.read();
			if (current !== raw) await local.compareAndSet(current, raw);
		} catch {
			return;
		}
	};

	return {
		async read() {
			const remote = await server.read();
			const account = server.account();
			if (remote !== null) {
				await mirrorBestEffort(remote, account);
				return remote;
			}
			if (!server.canImport()) return null;
			const own = await local.read();
			if (own === null || !(await ownsLocal(account)) || server.account() !== account || !server.canImport()) return null;
			if (await server.compareAndSet(null, own)) return own;
			return server.read();
		},

		async compareAndSet(expected, raw) {
			const account = server.account();
			if (!(await server.compareAndSet(expected, raw))) return false;
			await mirrorBestEffort(raw, account);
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
