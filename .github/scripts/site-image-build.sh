#!/usr/bin/env bash
#
# Build the website's release image from a checked release artifact: stage the Docker context
# (the three builds, the build's manifest, the site's nginx configuration and snippets) and build
# docker/site.Dockerfile with the runner's own Docker daemon, for linux/amd64, with no
# attestation manifests of BuildKit's own (the job attests the pushed digest). Nothing is pulled
# but the base image the Dockerfile pins by digest, which is pulled into the local image store
# first: BuildKit does not keep a FROM image there, and site-image-check.sh reads the base's
# layers from it. Nothing is pushed.
#
# Usage: site-image-build.sh IMAGE DOMAIN RELEASE_DIR
#   IMAGE        the name and tag to give the image, <registry>/web:<commit>
#   DOMAIN       the site's base name, dev-dot.li or dot.li
#   RELEASE_DIR  holds site/ (host/, app/, protocol/) and manifest.sha256, already checked
#                against each other
# Output: the build's log on stderr. The image is left in the local Docker daemon.
# Exit: 0 built; 64 usage; 1 the build failed.
# Example: site-image-build.sh "$IMAGE:$GITHUB_SHA" dev-dot.li release

set -euo pipefail
export LC_ALL=C

[ "$#" -eq 3 ] || { echo "usage: $0 IMAGE DOMAIN RELEASE_DIR" >&2; exit 64; }
image="$1" domain="$2" release="$3"
[[ "$domain" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || { echo "not a domain: $domain" >&2; exit 64; }
[ -d "$release/site" ] && [ -f "$release/manifest.sha256" ] || { echo "$release lacks site/ or manifest.sha256" >&2; exit 64; }

here="$(cd "$(dirname "$0")/../.." && pwd)"
context="$(mktemp -d)"
trap 'rm -rf -- "$context"' EXIT

cp -a "$release/site" "$context/site"
cp "$release/manifest.sha256" "$context/manifest.sha256"
cp "$here/nginx/nginx.site.conf.template" "$context/"
cp -a "$here/nginx/snippets" "$context/snippets"

# The pin without its tag: <repository>@sha256:<digest>, how site-image-check.sh names it too.
pin="$(sed -n 's/^FROM \([^ ]*@sha256:[0-9a-f]\{64\}\).*/\1/p' "$here/docker/site.Dockerfile" | head -1)"
[ -n "$pin" ] || { echo "no FROM <ref>@sha256 in docker/site.Dockerfile" >&2; exit 1; }
repository="${pin%@*}"
[[ "${repository##*/}" == *:* ]] && repository="${repository%:*}"
docker pull --platform linux/amd64 "$repository@${pin#*@}" >&2

revision="${GITHUB_SHA:-$(git -C "$here" rev-parse HEAD)}"
docker build "$context" \
  --file "$here/docker/site.Dockerfile" \
  --build-arg "DOMAIN=$domain" \
  --label "org.opencontainers.image.revision=$revision" \
  --label "org.opencontainers.image.source=https://github.com/${GITHUB_REPOSITORY:-Polkadot-Community-Foundation/dotli-community}" \
  --label "org.opencontainers.image.title=$domain" \
  --platform linux/amd64 \
  --provenance=false \
  --sbom=false \
  --pull=false \
  --tag "$image" >&2
