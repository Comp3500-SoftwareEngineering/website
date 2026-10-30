function normalizeSearch(value: string) {
	return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export function matchesSearch(text: string, query: string) {
	const searchable = normalizeSearch(text);
	return query.trim().split(/\s+/).every((term) => searchable.includes(normalizeSearch(term)));
}
