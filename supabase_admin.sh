#!/usr/bin/env bash
set -euo pipefail

usage='Usage: bash supabase_admin.sh [--list-all] [--list-admin] [--list-user] [--add-admin EMAIL...] [--delete-user EMAIL...]'
page_size=200

if [[ -t 1 && -z ${NO_COLOR:-} ]]; then
	bold=$'\e[1m' dim=$'\e[2m' green=$'\e[32m' yellow=$'\e[33m' red=$'\e[31m' reset=$'\e[0m'
else
	bold='' dim='' green='' yellow='' red='' reset=''
fi

die() {
	printf '%s[-]%s %s\n' "$red" "$reset" "$*" >&2
	exit 1
}

from_env_file() {
	local file
	file=$(dirname "$0")/deploy/.env
	[[ -f $file ]] || return 0
	sed -n "s/^$1=//p" "$file" | tail -n 1 | tr -d "\"' \r"
}

api() {
	local method=$1 path=$2 body=${3:-} reply code
	reply=$(printf 'apikey: %s\nAuthorization: Bearer %s\n' "$key" "$key" |
		curl -sS --max-time 30 -X "$method" -H @- -H 'Content-Type: application/json' \
			${body:+--data "$body"} -w '\n%{http_code}' "$url/auth/v1/admin/$path") || die "cannot reach $url"
	code=${reply##*$'\n'}
	reply=${reply%$'\n'*}
	[[ $code == 2* ]] || die "Supabase answered $code: $(jq -r '.msg // .message // .error // empty' <<<"$reply" 2>/dev/null)"
	printf '%s' "$reply"
}

all_users() {
	local page=1 batch all='[]'
	while :; do
		batch=$(api GET "users?page=$page&per_page=$page_size" | jq -ce '.users | arrays') || exit 1
		all=$(printf '%s\n%s\n' "$all" "$batch" | jq -cs 'add')
		(($(jq length <<<"$batch") < page_size)) && break
		((page++))
	done
	printf '%s' "$all"
}

list() {
	local title=$1 filter=$2 hidden=${3:-} users width rows
	users=$(all_users) || exit 1
	width=$(jq '[.[] | .email // "(no email)" | length] | max // 0' <<<"$users")
	rows=$(jq -r --arg hidden "$hidden" "map(select($filter)) | sort_by(.email)[] | [
		.email // \"(no email)\",
		(.app_metadata.providers // [] | join(\",\") | if . == \"\" then \"-\" else . end),
		(.last_sign_in_at // \"never\")[0:10],
		(.app_metadata.role // \"\" | if . == \$hidden then \"\" else . end)
	] | map(tostring | gsub(\"[[:cntrl:]]\"; \"\")) | @tsv" <<<"$users") || exit 1
	printf '\n%s%s%s  %s%s%s\n' "$bold" "$title" "$reset" "$dim" "$(grep -c . <<<"$rows" || true)" "$reset"
	if [[ -z $rows ]]; then
		printf '  %snone%s\n' "$dim" "$reset"
		return
	fi
	local email providers seen role
	while IFS=$'\t' read -r email providers seen role; do
		printf '  %-*s   %s%-8s %s%s' "$width" "$email" "$dim" "$providers" "$seen" "$reset"
		[[ -z $role ]] || printf '%*s%s%s%s' "$((13 - ${#seen}))" '' "$yellow" "$role" "$reset"
		printf '\n'
	done <<<"$rows"
}

check_email() {
	[[ $1 =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || die "not an email: $1"
	tr '[:upper:]' '[:lower:]' <<<"$1"
}

resolve_users() {
	local users email match missing=()
	users=$(all_users) || exit 1
	resolved=()
	for email in "$@"; do
		match=$(jq -r --arg email "$email" 'map(select((.email // "" | ascii_downcase) == $email))
			| if length == 1 then .[0] | "\(.id) \(.app_metadata.role // "user")" else empty end' <<<"$users")
		if [[ -z $match ]]; then
			missing+=("$email")
		else
			resolved+=("$email $match")
		fi
	done
	if ((${#missing[@]})); then
		for email in "${missing[@]}"; do
			printf '%s[-]%s No account: %s\n' "$red" "$reset" "$email" >&2
		done
		die 'Nothing was changed.'
	fi
}

add_admins() {
	local resolved=() entry email id role added=0
	resolve_users "$@"
	echo
	for entry in "${resolved[@]}"; do
		read -r email id role <<<"$entry"
		if [[ $role == admin ]]; then
			printf '  %s[=]%s Already an admin: %s\n' "$yellow" "$reset" "$email"
			continue
		fi
		api PUT "users/$id" '{"app_metadata":{"role":"admin"}}' >/dev/null
		printf '  %s[+]%s Admin added: %s\n' "$green" "$reset" "$email"
		added=1
	done
	((added)) && printf '\n  %sThey must sign out and sign in again.%s\n' "$dim" "$reset"
	return 0
}

delete_users() {
	local resolved=() entry email id role reply
	resolve_users "$@"
	echo
	for entry in "${resolved[@]}"; do
		read -r email id role <<<"$entry"
		printf '  %s[!]%s %s (%s)\n' "$yellow" "$reset" "$email" "$role"
	done
	read -r -p $'\nDelete these Supabase Auth accounts? [y/N] ' reply
	[[ $reply =~ ^[Yy]$ ]] || die 'Aborted. Nothing was changed.'
	echo
	for entry in "${resolved[@]}"; do
		read -r email id role <<<"$entry"
		api DELETE "users/$id" >/dev/null
		printf '  %s[-]%s User deleted: %s\n' "$red" "$reset" "$email"
	done
	return 0
}

actions=() add_emails=() delete_emails=()
while (($#)); do
	case $1 in
		--list-all) actions+=(all) ;;
		--list-admin) actions+=(admins) ;;
		--list-user) actions+=(users) ;;
		--add-admin)
			actions+=(add)
			while (($# > 1)) && [[ $2 != --* ]]; do
				add_emails+=("$(check_email "$2")")
				shift
			done
			((${#add_emails[@]})) || die '--add-admin needs at least one email'
			;;
		--delete-user)
			actions+=(delete)
			while (($# > 1)) && [[ $2 != --* ]]; do
				delete_emails+=("$(check_email "$2")")
				shift
			done
			((${#delete_emails[@]})) || die '--delete-user needs at least one email'
			;;
		-h | --help)
			cat <<EOF
$usage

Manage Supabase Auth accounts using SUPABASE_URL (or SUPABASE_ISSUER) and SUPABASE_SECRET_KEY in deploy/.env.

Options:
  --list-all              List all accounts
  --list-admin            List admin accounts
  --list-user             List non-admin accounts
  --add-admin EMAIL...    Grant the admin role to one or more existing accounts
  --delete-user EMAIL...  Delete one or more Supabase Auth accounts (asks confirmation)
  -h, --help              Show this help message
EOF
			exit 0
			;;
		*) die "unknown option: $1. $usage" ;;
	esac
	shift
done
((${#actions[@]})) || die "$usage"

for tool in curl jq; do
	command -v "$tool" >/dev/null || die "missing: $tool"
done

url=$(from_env_file SUPABASE_URL)
if [[ -z $url ]]; then
	url=$(from_env_file SUPABASE_ISSUER)
	url=${url%/auth/v1}
fi
url=${url%/}
[[ -n $url ]] || die 'set SUPABASE_URL or SUPABASE_ISSUER in deploy/.env'
[[ $url =~ ^https://|^http://(127\.0\.0\.1|localhost)(:|$) ]] || die "the Supabase URL must use https: $url"

key=$(from_env_file SUPABASE_SECRET_KEY)
[[ -n $key ]] || die 'set SUPABASE_SECRET_KEY in deploy/.env (Supabase dashboard, Project Settings, API Keys)'
[[ $key != sb_publishable_* ]] || die 'that is the publishable key; this needs the secret key'

for action in "${actions[@]}"; do
	case $action in
		all) list Accounts true ;;
		admins) list Admins '.app_metadata.role == "admin"' admin ;;
		users) list Users '.app_metadata.role != "admin"' ;;
		add) add_admins "${add_emails[@]}" ;;
		delete) delete_users "${delete_emails[@]}" ;;
	esac
done
echo
