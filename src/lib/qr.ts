export async function qrSvgDataUri(text: string): Promise<string> {
	const { renderSVG } = await import('uqr');
	return `data:image/svg+xml;utf-8,${encodeURIComponent(renderSVG(text, { ecc: 'M', border: 2 }))}`;
}
