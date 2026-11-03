import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGenerator } from 'unocss';
import config from '../uno.config.ts';

test('component styles include only the light theme', async () => {
	const uno = await createGenerator(config);
	const { css } = await uno.generate('btn input breadcrumbs');
	assert.match(css, /data-theme=light/);
	assert.doesNotMatch(css, /data-theme=dark|prefers-color-scheme[^}]*dark|color-scheme:\s*dark/);
});
