const PUBLIC_HOST = /^([a-z0-9][a-z0-9-]*)-dev-store\.4realcomputer\.com$/;

export function previewHost(host) {
	const name = PUBLIC_HOST.exec(host)?.[1];
	return name ? `${name}-website.ummit.workers.dev` : null;
}

export default {
	async fetch(request) {
		const url = new URL(request.url);
		const publicHost = url.hostname;
		const target = previewHost(publicHost);
		if (!target) return new Response('Not found', { status: 404 });
		url.hostname = target;
		const upstream = await fetch(new Request(url, request), { redirect: 'manual' });
		const response = new Response(upstream.body, upstream);
		response.headers.set('X-Robots-Tag', 'noindex');
		const location = response.headers.get('Location');
		if (location) response.headers.set('Location', location.replace(`//${target}`, `//${publicHost}`));
		return response;
	},
};
