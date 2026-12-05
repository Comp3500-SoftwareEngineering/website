#!/usr/bin/env bash
#
# Everything that must pass before a commit. Run it from anywhere in the repository.
#
#   ./unit-checking.sh
#
# The pre-commit hook runs it. Enable the hook once per clone:
#
#   git config core.hooksPath .githooks

die() {
	printf '%s\n' "$*" >&2
	exit 1
}

need() {
	local tool=$1
	local hint=$2

	command -v "$tool" &>/dev/null || die "missing: $tool ($hint)"
}

step() {
	printf '==> %s\n' "$*"
	"$@" || die "failed: $*"
}

# A hook inherits these, and they would point git at the commit in progress.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_PREFIX

cd "${BASH_SOURCE[0]%/*}" 2>/dev/null || [[ -f unit-checking.sh ]] || die 'cannot find the repository root'

need bun 'https://bun.sh'
need go 'https://go.dev/dl'
need docker 'install Docker with the compose plugin'
docker info &>/dev/null || die 'the Docker daemon is not running'

step bun run check
step bun test
step bun run build
(
	cd backend || exit
	printf '==> gofmt -l .\n'
	unformatted=$(gofmt -l .) && [[ -z $unformatted ]] || die "failed: gofmt -l . $unformatted"
	step go vet ./...
	step go test ./...
) || exit
step docker build --quiet --target api --tag unit-checking/api backend
step docker build --quiet --target devissuer --tag unit-checking/devissuer backend

echo 'all checks passed'
