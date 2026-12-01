#!/usr/bin/env bash
set -euo pipefail

if (( $# < 3 || $# > 4 )); then
  echo 'Usage: deploy/upload-runtime.sh BUILD_DIR USER@HOST REMOTE_DIR [web|api|both]' >&2
  exit 2
fi

build_dir=$(CDPATH= cd -- "$1" && pwd -P)
login=$2
remote_dir=$3
target=${4-both}
script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)

if [[ ! $login =~ ^([a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?([a-zA-Z0-9][a-zA-Z0-9_.-]*|\[[a-fA-F0-9:.]+\])$ ]]; then
  echo 'Use an SSH alias or user@hostname, user@IPv4, or user@[IPv6].' >&2
  exit 2
fi
if [[ ! $remote_dir =~ ^/[a-zA-Z0-9_./-]+$ ]]; then
  echo 'Use an absolute remote directory with letters, digits, slashes, dots, underscores, or hyphens.' >&2
  exit 2
fi

file_list=$(mktemp)
trap 'rm -f -- "$file_list"' EXIT
node "$script_dir/runtime-files.mjs" "$target" "$build_dir" > "$file_list"
rsync -aHrz -e ssh --partial-dir=.rsync-partial --progress --files-from="$file_list" \
  -- "$build_dir/" "$login:${remote_dir%/}/"
