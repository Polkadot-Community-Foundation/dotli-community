#!/usr/bin/env bash
#
# Upload a planned dotli release to its website bucket, each file as a new object with its
# metadata, through the JSON API's multipart insert with ifGenerationMatch=0: an upload to a name
# that is taken is refused, so nothing is ever replaced. Every created object is checked against
# the response: name, size, MD5, Content-Type, Cache-Control, Content-Encoding, and no
# Content-Disposition, Content-Language, custom metadata or custom time. A name that is already
# taken (412, or 403 where the caller may not overwrite) is read back and must pass the same
# check, so an upload whose answer was lost, or a resumed run, finishes; another object under the
# name fails the run. A release whose manifest.sha256 is already stored is complete and refused.
#
# Usage: gcs-publish-release.sh BUCKET PREFIX PLAN
#   BUCKET  the bucket's name
#   PREFIX  where the release goes, releases/<full commit>
#   PLAN    lines from static-site-plan.sh: object, file, content type, cache control, encoding
# Environment: CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE, the credentials file of
#   google-github-actions/auth, from which gcloud mints short-lived access tokens. Tokens are
#   masked in the log and never printed.
# Output: one line per object (created or present) on stdout, by its name under the prefix. On
#   failure, only the HTTP status and Cloud Storage's error code and reason, never its message:
#   this log is public.
# Exit: 0 every object is in place and checked; 64 usage; 1 a token, an upload or a check failed.
# Example: gcs-publish-release.sh "$BUCKET" "releases/$GITHUB_SHA" plan.tsv

set -euo pipefail
export LC_ALL=C

fail() { echo "::error::$*" >&2; exit 1; }

[ "$#" -eq 3 ] || { echo "usage: $0 BUCKET PREFIX PLAN" >&2; exit 64; }
bucket="$1" prefix="$2" plan="$3"
[[ "$bucket" =~ ^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$ ]] || fail "not a bucket name"
[[ "$prefix" =~ ^releases/[0-9a-f]{40}$ ]] || fail "not a release prefix: $prefix"
[ -f "$plan" ] || fail "no plan at $plan"
[ -n "${CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE:-}" ] && [ -f "$CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE" ] \
  || fail "CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE does not name a credentials file"
command -v gcloud > /dev/null || fail "gcloud is not on the runner"

work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT

token=""
token_at=0
refresh_token() {
  # A federated access token expires with the GitHub token it was exchanged for, which can be
  # minutes: a fresh one every two minutes, or at once with "force" after a 401.
  if [ -z "$token" ] || [ "${1:-}" = force ] || [ $(($(date +%s) - token_at)) -gt 120 ]; then
    token="$(gcloud auth print-access-token --quiet < /dev/null 2> /dev/null)" || fail "no access token from the credentials file"
    [ -n "$token" ] || fail "no access token from the credentials file"
    echo "::add-mask::$token"
    token_at="$(date +%s)"
  fi
}

# The object's expected metadata, as Cloud Storage reports it.
expected_json() {
  jq -n --arg name "$1" --arg size "$2" --arg md5 "$3" --arg type "$4" --arg cache "$5" --arg enc "$6" \
    '{name: $name, size: $size, md5Hash: $md5, contentType: $type, cacheControl: $cache}
     + (if $enc == "-" then {} else {contentEncoding: $enc} end)'
}

matches() {
  # The response holds every expected field with the same value, no encoding when none is
  # expected, and none of the fields that would change how a browser treats the answer.
  jq -e --argjson want "$2" \
    '. as $got | ($want | to_entries | all(.value == $got[.key]))
     and (($want | has("contentEncoding")) or ($got.contentEncoding // "") == "")
     and ([.contentDisposition, .contentLanguage, .metadata, .customTime] | all(. == null))' "$1" > /dev/null 2>&1
}

reason() {
  jq -r '[.error.code // empty, .error.status // empty, (.error.errors[0].reason // empty)] | map(tostring) | join(" ")' "$1" 2> /dev/null || true
}

# A complete release is never written again; the check also fails early when the release is not
# open for publishing (403).
refresh_token
status=0
http="$(curl --silent --show-error --proto '=https' --tlsv1.2 --retry 3 --retry-delay 5 \
  -H @<(printf 'Authorization: Bearer %s\n' "$token") --output "$work/response" --write-out '%{http_code}' \
  "https://storage.googleapis.com/storage/v1/b/${bucket}/o/${prefix//\//%2F}%2Fmanifest.sha256?fields=name")" || status=$?
case "$status:${http:-}" in
  0:404) ;;
  0:200) fail "$prefix/manifest.sha256 exists: the release is complete and is never written again" ;;
  0:403) fail "$prefix/ is not open for publishing (HTTP 403)" ;;
  *) fail "the check for $prefix/manifest.sha256 failed (curl exit $status, HTTP ${http:-none}; $(reason "$work/response"))" ;;
esac

count=0
while IFS=$'\t' read -r object file type cache enc; do
  [ -n "$object" ] || continue
  [[ "$object" =~ ^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$ ]] && [[ "$object" != *..* ]] || fail "not an object name: $object"
  [ -f "$file" ] || fail "no file at $file"
  name="$prefix/$object"
  size="$(stat -c %s -- "$file")"
  md5="$(openssl dgst -md5 -binary < "$file" | base64)"
  want="$(expected_json "$name" "$size" "$md5" "$type" "$cache" "$enc")"

  # multipart/related: the object's resource, then its bytes.
  boundary="dotli-$(openssl rand -hex 16)"
  body="$work/body" response="$work/response"
  {
    printf -- '--%s\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' "$boundary"
    jq -c 'del(.size, .md5Hash)' <<< "$want"
    printf -- '\r\n--%s\r\nContent-Type: %s\r\n\r\n' "$boundary" "$type"
    cat -- "$file"
    printf -- '\r\n--%s--\r\n' "$boundary"
  } > "$body"

  url="https://storage.googleapis.com/upload/storage/v1/b/${bucket}/o?uploadType=multipart&ifGenerationMatch=0"
  # Retried on transient failures only (timeouts, 408, 429, 5xx). Each attempt only creates, so
  # should an attempt whose answer was lost have stored the object, the next is refused and the
  # object is read back below. A 401 is an expired token: one fresh token, the same object again.
  for try in 1 2; do
    refresh_token
    status=0
    http="$(curl --silent --show-error --fail-with-body --proto '=https' --tlsv1.2 \
      --retry 3 --retry-delay 5 --connect-timeout 30 --speed-limit 1024 --speed-time 60 \
      -X POST -H @<(printf 'Authorization: Bearer %s\n' "$token") \
      -H "Content-Type: multipart/related; boundary=$boundary" --data-binary @"$body" \
      --output "$response" --write-out '%{http_code}' "$url")" || status=$?
    [ "${http:-}" = 401 ] && [ "$try" = 1 ] && { refresh_token force; continue; }
    break
  done

  if [ "$status" -eq 0 ]; then
    matches "$response" "$want" || fail "the stored $name does not match its plan"
    echo "created $name"
  elif [ "${http:-}" = 412 ] || [ "${http:-}" = 403 ]; then
    first="${http}"
    refresh_token force
    get="https://storage.googleapis.com/storage/v1/b/${bucket}/o/${name//\//%2F}?fields=name,size,md5Hash,contentType,cacheControl,contentEncoding,contentDisposition,contentLanguage,metadata,customTime"
    curl --silent --show-error --fail-with-body --proto '=https' --tlsv1.2 --retry 3 --retry-delay 5 \
      -H @<(printf 'Authorization: Bearer %s\n' "$token") --output "$response" "$get" \
      || fail "the upload of $name was refused (HTTP $first) and it cannot be read back ($(reason "$response")); is this release open for publishing?"
    matches "$response" "$want" \
      || fail "$name exists with other content or metadata; objects are never replaced, so publish another commit"
    echo "present $name"
  else
    fail "the upload of $name failed (curl exit $status, last HTTP status ${http:-none}; $(reason "$response"))"
  fi
  count=$((count + 1))
done < "$plan"

unset token
[ "$count" -gt 0 ] || fail "the plan is empty"
planned="$(grep -c . "$plan")"
[ "$count" -eq "$planned" ] || fail "$count objects handled, $planned planned"
echo "$count objects under $prefix/"
