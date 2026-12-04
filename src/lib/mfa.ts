export type AssuranceLevel = string | null | undefined;

export function methodNames(entries: readonly (string | { method: string })[] | null | undefined): string[] {
	return (entries ?? []).map((entry) => (typeof entry === 'string' ? entry : entry.method));
}

export interface SecondFactorSetup {
	secret: string;
	uri: string;
	qrCode?: string;
}

export interface SecondFactor {
	setup?: SecondFactorSetup;
	verify(code: string): Promise<void>;
}

export function needsSecondFactor(level: AssuranceLevel, methods: readonly string[]): boolean {
	if (hasStrongAssurance(level)) return false;
	return methods.length === 0 || methods.some((method) => method !== 'oauth');
}

export function hasStrongAssurance(level: AssuranceLevel): boolean {
	return level === 'aal2' || level === 'aal3';
}
