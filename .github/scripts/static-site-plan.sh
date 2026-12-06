#!/usr/bin/env bash
#
# Plan the upload of one dotli release: every file of the three builds, with the metadata the
# website's load balancer serves it with. The bucket holds no server, so each object carries what
# nginx (nginx/nginx.conf.template, nginx/snippets/) used to decide per request:
#   Content-Type      from the file's extension, the types nginx 1.24's mime.types gives
#                     (application/octet-stream where it has none, as nginx's default_type)
#   Cache-Control     "public, max-age=31536000, immutable" under assets/ (content-hashed names),
#                     "no-cache" for everything else
#   Content-Encoding  gzip when the build wrote a .gz sibling (scripts/compressDist.ts): the
#                     object holds the gzip bytes, and Cloud Storage decompresses them for a
#                     client that does not accept gzip. The .br siblings are not uploaded. The
#                     .well-known files are always stored as they are: the App Links and
#                     associated-domains fetchers get the bytes with no encoding to undo.
#
# The website's routes serve the files of host/ and app/ outside assets/ by an exact route each,
# from lists kept with the routes. HOST_FILES and APP_FILES below are the same lists: a build whose
# files differ is refused, since a file missing from the routes would be answered with the shell.
#
# Usage: static-site-plan.sh SITE_DIR
#   SITE_DIR  holds host/, app/ and protocol/, the three dist folders
# Output: one line per object on stdout, tab-separated:
#   <object under the release> <file to upload> <content type> <cache control> <content encoding or ->
# Exit: 0 planned; 64 usage; 1 the build is not what the routes expect (the reason on stderr).
# Example: static-site-plan.sh site > plan.tsv

set -euo pipefail
export LC_ALL=C

HOST_FILES=(
  .vite/manifest.json
  .well-known/apple-app-site-association
  .well-known/assetlinks.json
  brand/devnet/favicon-64.png
  brand/devnet/icon-192.png
  brand/devnet/icon-512.png
  favicon.svg
  host-sw.js
  host_version.json
  icon-192.png
  icon-512.png
  index.html
  landing.html
  manifest.webmanifest
  session.html
)

APP_FILES=(
  app-sw.js
  favicon.svg
  host_version.json
  index.html
)

fail() { echo "static-site-plan: $*" >&2; exit 1; }

[ "$#" -eq 1 ] || { echo "usage: $0 SITE_DIR" >&2; exit 64; }
site="$1"
for build in host app protocol; do
  [ -d "$site/$build" ] || fail "no $build/ in $site"
done

content_type() {
  case "$1" in
    *.html) echo text/html ;;
    *.js | *.mjs) echo application/javascript ;;
    *.json) echo application/json ;;
    *.css) echo text/css ;;
    *.svg) echo image/svg+xml ;;
    *.png) echo image/png ;;
    *.jpg | *.jpeg) echo image/jpeg ;;
    *.webp) echo image/webp ;;
    *.ico) echo image/x-icon ;;
    *.woff2) echo font/woff2 ;;
    *.woff) echo font/woff ;;
    *.wasm) echo application/wasm ;;
    *.txt) echo text/plain ;;
    # No entry in nginx's mime.types: its default_type.
    *.webmanifest | *.scale | *.dat | *.map | */apple-app-site-association) echo application/octet-stream ;;
    *) return 1 ;;
  esac
}

check_listed() {
  local build="$1"
  shift
  local expected actual
  expected="$(printf '%s\n' "$@" | sort)"
  actual="$(cd "$site/$build" && find . -type f ! -path './assets/*' ! -name '*.gz' ! -name '*.br' | sed 's#^\./##' | sort)"
  if [ "$expected" != "$actual" ]; then
    echo "static-site-plan: the $build build's files outside assets/ differ from the routes' list:" >&2
    diff <(echo "$expected") <(echo "$actual") >&2 || true
    exit 1
  fi
}

check_listed host "${HOST_FILES[@]}"
check_listed app "${APP_FILES[@]}"

for build in host app protocol; do
  while IFS= read -r -d '' path; do
    rel="${path#"$site/"}"
    [[ "$rel" =~ ^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$ ]] && [[ "$rel" != *..* ]] \
      || fail "not a name the release takes: $rel"
    case "$rel" in
      *.br) continue ;;
      *.gz)
        [ -f "${path%.gz}" ] || fail "$rel has no uncompressed sibling"
        continue
        ;;
    esac
    type="$(content_type "$rel")" || fail "no content type for $rel; add its extension to this script"
    case "$rel" in
      */assets/*) cache="public, max-age=31536000, immutable" ;;
      *) cache="no-cache" ;;
    esac
    if [ -f "$path.gz" ] && [[ "$rel" != host/.well-known/* ]]; then
      printf '%s\t%s\t%s\t%s\t%s\n' "$rel" "$path.gz" "$type" "$cache" gzip
    else
      printf '%s\t%s\t%s\t%s\t%s\n' "$rel" "$path" "$type" "$cache" -
    fi
  done < <(find "$site/$build" -type f -print0 | sort -z)
done
