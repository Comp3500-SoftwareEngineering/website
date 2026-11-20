---
name: release
description: Cut a versioned release of the COMP/3500 storefront. Bumps package.json, writes minimal release notes, and creates an annotated git tag. Use when the user asks to release, tag, or ship a version such as v0.1.0. Only the GitHub user UmmItKin may release.
disable-model-invocation: true
---

# Release

Only **UmmItKin** can release. Check before anything else:

```sh
gh api user --jq .login   # must print UmmItKin
```

If it prints anything else, or fails, stop and tell the user that only UmmItKin can release.

## Steps

1. Take the version from the user, for example `v0.1.0`. Use semver with a leading `v`.
2. Require a clean `main` that contains `origin/main`:
   ```sh
   git status --porcelain          # must be empty
   git fetch && git merge-base --is-ancestor origin/main HEAD
   ```
3. Run the checks. Stop on any failure:
   ```sh
   bun run check && bun test && bun run build
   ```
4. Set `"version"` in `package.json` to the version without the `v`.
5. Write the notes to `docs/releases/vX.Y.Z.md` from the commits since the last tag (`git describe --tags --abbrev=0`, or the whole history for the first release). One bullet per user-visible change, under at most three `##` headings. No title, no commit hashes, no tooling chores.
   ```md
   ## Features
   - …

   ## Fixes
   - …

   ## Contributors
   @login @login
   ```
   List the GitHub login of everyone with a commit in the range. GitHub shows their avatars on the release only when the notes @mention them:
   ```sh
   gh api repos/{owner}/{repo}/compare/PREV_TAG...main --jq '[.commits[].author.login] | unique | map("@" + .) | join(" ")'
   gh api repos/{owner}/{repo}/contributors --jq 'map("@" + .login) | join(" ")'   # first release
   ```
6. Commit the version and notes together, then tag that commit with the same notes:
   ```sh
   git add package.json docs/releases/vX.Y.Z.md
   git commit -m "chore: release vX.Y.Z"
   git tag -a vX.Y.Z --cleanup=whitespace -m vX.Y.Z -m "$(cat docs/releases/vX.Y.Z.md)"
   ```

## Publishing

Do not push and do not create a GitHub release. UmmItKin pushes and publishes:

```sh
git push origin main vX.Y.Z
gh release create vX.Y.Z --title vX.Y.Z --notes-file docs/releases/vX.Y.Z.md
```
