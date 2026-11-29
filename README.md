# Comp3500-SoftwareEngineering

[![Astro](https://img.shields.io/badge/Astro-BC52EE?style=flat-square&logo=astro&logoColor=white)](https://astro.build)
[![UnoCSS](https://img.shields.io/badge/UnoCSS-333333?style=flat-square&logo=unocss&logoColor=white)](https://unocss.dev)
[![Bun](https://img.shields.io/badge/Bun-F9F1E1?style=flat-square&logo=bun&logoColor=black)](https://bun.sh)

A static PC hardware storefront. It has no backend. The catalogue lives in `src/data/products.ts`.

- `/products/` lists every part, with search and category filters kept in the URL.
- `/products/<slug>/` shows one part.
- `/build/` lets you pick one part per category, set quantities, and check compatibility and the total. It keeps several named builds in the browser and shares a build by link.

## Development

```sh
bun install
bun run astro dev --background
```

Run `bun run astro dev status` to find the local URL. Run `bun run astro dev stop` to stop the server.

### Sign-in

Set these public values in `.env` locally or in the deployment build environment, then rebuild.

```sh
PUBLIC_SUPABASE_URL=https://your-project.supabase.co
PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Enable email magic links and Google sign-in in Supabase Auth. Set the Site URL and allow each deployed or local `/login/` redirect URL. Register the callback URL shown by Supabase in Google's OAuth settings. Configure custom SMTP for public email delivery. Keep Google and SMTP secrets in the provider dashboard. [Email setup](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [Google setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls) · [SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp)

## Checks and build

```sh
bun run check   # type check
bun test        # unit and exhaustive tests, about 10 seconds
bun run build   # static site into dist/
```

The browser tests need a running server and [`agent-browser`](https://github.com/vercel-labs/agent-browser) on your `PATH`:

```sh
TEST_URL=http://localhost:4321 bun run test:navigation   # scripted journeys at several screen widths
TEST_URL=http://localhost:4321 bun run test:ui           # Bombadil explores the UI at random for 2 minutes (needs chromium)
```

## Working with coding agents

[`AGENTS.md`](AGENTS.md) holds the commands, architecture notes, and verification rules for every agent. `CLAUDE.md` is a symlink to it for Claude Code.

The repo commits three verification skills in `.agents/skills/verify-*/`, with links from `.claude/skills/` for Claude Code:

- `verify-storefront` drives the real site in a browser and captures evidence.
- `verify-build-session` checks saved builds across every order of actions in two tabs.
- `verify-share-link` checks that share links and saved builds restore every build in the catalogue.

The pstack skills are recorded in `skills-lock.json`. Run this once after you clone:

```sh
npx skills experimental_install -y
```

On Windows, enable symlinks before you clone (`git config --global core.symlinks true` and Developer Mode). Without them, Claude Code cannot see the skills in `.claude/skills/`.
