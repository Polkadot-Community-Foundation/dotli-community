#!/usr/bin/env bash
#
# List the objects a planned dotli release must leave in its bucket, each with the size, MD5
# (base64, as Cloud Storage reports it), Content-Type, Cache-Control and Content-Encoding the
# upload gives it. Published with the release as objects.json, so that the prefix can be checked
# object by object before the release goes live.
#
# Usage: static-site-objects.sh PREFIX PLAN
#   PREFIX  releases/<full commit>
#   PLAN    lines from static-site-plan.sh
# Output: a JSON list on stdout, in plan order.
# Exit: 0 written; 64 usage; 1 a planned file is missing.
# Example: static-site-objects.sh "releases/$GITHUB_SHA" plan.tsv > objects.json

set -euo pipefail
export LC_ALL=C

[ "$#" -eq 2 ] || { echo "usage: $0 PREFIX PLAN" >&2; exit 64; }
prefix="$1" plan="$2"
[[ "$prefix" =~ ^releases/[0-9a-f]{40}$ ]] || { echo "not a release prefix: $prefix" >&2; exit 64; }

while IFS=$'\t' read -r object file type cache enc; do
  [ -n "$object" ] || continue
  [ -f "$file" ] || { echo "no file at $file" >&2; exit 1; }
  jq -n --arg name "$prefix/$object" --arg size "$(stat -c %s -- "$file")" \
    --arg md5 "$(openssl dgst -md5 -binary < "$file" | base64)" --arg type "$type" --arg cache "$cache" --arg enc "$enc" \
    '{name: $name, size: $size, md5Hash: $md5, contentType: $type, cacheControl: $cache}
     + (if $enc == "-" then {} else {contentEncoding: $enc} end)'
done < "$plan" | jq -s .
