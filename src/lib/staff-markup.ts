export const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
	.replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

export function photo(product: { image?: string; name?: string }) {
	if (!product.image) return '<span class="staff-photo" aria-hidden="true"></span>';
	return `<img class="staff-photo" src="${escape(product.image)}" alt="" width="52" height="52" loading="lazy">`;
}
