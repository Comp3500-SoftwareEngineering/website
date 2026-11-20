# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Shared instructions for every coding agent live in AGENTS.md:

@AGENTS.md

## Claude Code: verification skills

Project skills in `.claude/skills/verify-*` are committed and describe how to prove changes:

- `verify-storefront`: launch an isolated preview (`.claude/skills/verify-storefront/verify.sh launch|doctor|stop`), drive features with `agent-browser`, and capture evidence. Its `features/` folder holds the per-feature journeys.
- `verify-build-session`: every two-tab interleaving of `BuildSession` saves (`tests/build-session.interleavings.test.mjs`). It documents one known finding, a stale-read lost update under cached cross-tab storage.
- `verify-share-link`: exhaustive sweep that share links and saved builds round-trip for the whole catalogue (`tests/share-link.exhaustive.test.mjs`).

Each formal skill records a sync commit. Read the skill before changing the code it covers.

pstack skills are locked in `skills-lock.json`. Restore them with `npx skills experimental_install -y`.
