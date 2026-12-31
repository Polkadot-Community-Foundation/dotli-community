#!/usr/bin/env bash
#
# Check a website release image before it is pushed, or before a pushed one is attested again:
#   layers   the image is the base docker/site.Dockerfile pins, plus layers that add nothing but
#            /etc/nginx/nginx.conf, /etc/nginx/snippets/*.conf and /srv/dotli (and remove only
#            /etc/nginx/conf.d and /etc/nginx/templates): a leftover fails here, before the
#            immutable tag is spent on the image
#   content  /srv/dotli holds exactly the files of the build's manifest.sha256 with their sha256,
#            and the manifest itself, byte for byte; nothing there is writable by others; the
#            nginx configuration names the site's domain
#   serving  run as the VMs run it (read-only root, no capabilities, user 10101, /tmp
#            the only writable path) and ask it what the routes must answer: the landing page,
#            the protocol frame, a session window, the hidden session file, the App Links file
#            uncompressed, a wasm module's type, a product's service worker, a sandbox page, and
#            an unknown host
#
# Usage: site-image-check.sh IMAGE DOMAIN RELEASE_DIR
#   IMAGE        a local image (a name with tag or digest, or an image id)
#   DOMAIN       the site's base name
#   RELEASE_DIR  holds site/ and manifest.sha256, checked against each other
# Output: one line per check on stdout; the first failure on stderr.
# Exit: 0 every check passed; 64 usage; 1 a check failed.
# Side effects: creates and removes one stopped container and one running container (port
#   127.0.0.1:18080), and a temporary directory holding a `docker save` of the image.
# Example: site-image-check.sh "$IMAGE:$GITHUB_SHA" dev-dot.li release

set -euo pipefail
export LC_ALL=C

[ "$#" -eq 3 ] || { echo "usage: $0 IMAGE DOMAIN RELEASE_DIR" >&2; exit 64; }
image="$1" domain="$2" release="$3"
[ -f "$release/manifest.sha256" ] || { echo "no manifest.sha256 in $release" >&2; exit 64; }

fail() { echo "site-image-check: $*" >&2; exit 1; }

work="$(mktemp -d)"
created="" running=""
cleanup() {
  [ -z "$created" ] || docker rm -f "$created" > /dev/null 2>&1 || true
  [ -z "$running" ] || docker rm -f "$running" > /dev/null 2>&1 || true
  rm -rf -- "$work"
}
trap cleanup EXIT

# Layers: the base's, then only the site's paths.
here="$(cd "$(dirname "$0")/../.." && pwd)"
pin="$(sed -n 's/^FROM \([^ ]*@sha256:[0-9a-f]\{64\}\).*/\1/p' "$here/docker/site.Dockerfile" | head -1)"
[ -n "$pin" ] || fail "no FROM <ref>@sha256 in docker/site.Dockerfile"
# By digest without the tag, as site-image-build.sh pulled it into the local store.
base="${pin%@*}"
[[ "${base##*/}" == *:* ]] && base="${base%:*}"
base="$base@${pin#*@}"
base_layers="$(docker image inspect --format '{{json .RootFS.Layers}}' "$base")"
image_layers="$(docker image inspect --format '{{json .RootFS.Layers}}' "$image")"
docker save --output "$work/image.tar" "$image"
python3 -I - "$work/image.tar" "$base_layers" "$image_layers" << 'PY' || fail "the image's layers are not the base plus the site's paths"
import json, re, sys, tarfile
saved, base, mine = sys.argv[1], json.loads(sys.argv[2]), json.loads(sys.argv[3])
if not base or mine[:len(base)] != base or len(mine) == len(base):
    sys.exit("the image's first layers are not the pinned base's")
allowed_dirs = {"etc", "etc/nginx", "etc/nginx/snippets", "srv", "srv/dotli", "tmp", "run"}
whiteouts = {"etc/nginx/.wh.conf.d", "etc/nginx/.wh.templates"}
with tarfile.open(saved) as archive:
    layers = json.load(archive.extractfile("manifest.json"))[0]["Layers"]
    if len(layers) != len(mine):
        sys.exit("docker save lists another number of layers than the image")
    for path in layers[len(base):]:
        with tarfile.open(fileobj=archive.extractfile(path), mode="r:*") as layer:
            for m in layer:
                name = m.name[2:] if m.name.startswith("./") else m.name
                name = name.rstrip("/")
                if not name or name in whiteouts:
                    continue
                if m.isdir() and (name in allowed_dirs or name.startswith("srv/dotli/") or name.startswith("etc/nginx/snippets/")):
                    continue
                if m.isfile() and (name == "etc/nginx/nginx.conf" or re.fullmatch(r"etc/nginx/snippets/[A-Za-z0-9._-]+\.conf", name) or name.startswith("srv/dotli/")):
                    continue
                sys.exit(f"a layer on top of the base holds {name}")
PY
echo "layers: the pinned base plus the site's paths"

# Content, from a container that never starts.
created="$(docker create "$image")"
docker cp "$created:/srv/dotli/." "$work/files"
docker cp "$created:/etc/nginx/nginx.conf" "$work/nginx.conf"

cmp -s "$work/files/manifest.sha256" "$release/manifest.sha256" || fail "the image's manifest.sha256 is not the build's"
listed="$(cut -d' ' -f3- "$release/manifest.sha256" | sort)"
present="$(cd "$work/files" && find . -type f ! -path ./manifest.sha256 | sed 's#^\./##' | sort)"
[ "$listed" = "$present" ] || fail "the image holds files the manifest does not list, or lacks some"
(cd "$work/files" && sha256sum --check --strict --quiet manifest.sha256) || fail "a file differs from the manifest"
[ -z "$(find "$work/files" -perm -o+w -print -quit)" ] || fail "a served file or directory is writable by others"
[ -z "$(find "$work/files" ! -type f ! -type d -print -quit)" ] || fail "something under /srv/dotli is neither a file nor a directory"
grep -qF "server_name ${domain};" "$work/nginx.conf" || fail "the nginx configuration does not name $domain"
echo "content: $(wc -l < "$release/manifest.sha256") files as the manifest lists them"

# Serving.
running="$(docker run --detach --read-only --tmpfs /tmp:rw,nosuid,nodev,noexec,size=64m,mode=1777 \
  --cap-drop ALL --security-opt no-new-privileges --user 10101:10101 --ulimit nofile=16384:16384 \
  -p 127.0.0.1:18080:8080 "$image")"
for _ in $(seq 1 30); do
  curl --silent --output /dev/null "http://127.0.0.1:18080/" && break
  sleep 1
done

# ask HOST PATH [curl options...]: headers to $work/h, body to $work/b, the status on stdout.
ask() {
  local host="$1" path="$2"
  shift 2
  curl --silent --show-error --max-time 10 --header "Host: $host" --dump-header "$work/h" \
    --output "$work/b" --write-out '%{http_code}' "$@" "http://127.0.0.1:18080$path"
}
header() { tr -d '\r' < "$work/h" | sed -n "s/^$1: //Ip" | head -1; }
expect() {
  local what="$1" got="$2" want="$3"
  [ "$got" = "$want" ] || fail "$what: got '$got', expected '$want'"
  echo "serving: $what"
}

expect "landing page" "$(ask "$domain" /)" 200
expect "landing page type" "$(header Content-Type)" "text/html"
expect "landing page HSTS" "$(header Strict-Transport-Security)" "max-age=31536000; includeSubDomains"
expect "landing page framing" "$(header X-Frame-Options)" "SAMEORIGIN"
cmp -s "$work/b" "$release/site/host/landing.html" || fail "the landing page is not host/landing.html"

expect "protocol frame" "$(ask "$domain" /p/)" 200
expect "protocol frame opener policy" "$(header Cross-Origin-Opener-Policy)" "same-origin"
expect "protocol frame embedder policy" "$(header Cross-Origin-Embedder-Policy)" "credentialless"
cmp -s "$work/b" "$release/site/protocol/index.html" || fail "/p/ is not protocol/index.html"

expect "session window" "$(ask "$domain" /s/auth)" 200
expect "session window framing" "$(header Content-Security-Policy)" "frame-ancestors 'none'"
cmp -s "$work/b" "$release/site/host/session.html" || fail "/s/auth is not host/session.html"
expect "session file hidden" "$(ask "$domain" /session.html)" 404

expect "App Links file" "$(ask "$domain" /.well-known/assetlinks.json --header 'Accept-Encoding: gzip')" 200
expect "App Links file encoding" "$(header Content-Encoding)" ""
cmp -s "$work/b" "$release/site/host/.well-known/assetlinks.json" || fail "assetlinks.json differs"

wasm="$(cd "$release/site/host" && find assets -type f -name '*.wasm' | sort | head -1)"
if [ -n "$wasm" ]; then
  expect "wasm module" "$(ask "$domain" "/$wasm" --header 'Accept-Encoding: gzip')" 200
  expect "wasm module type" "$(header Content-Type)" "application/wasm"
  [ ! -f "$release/site/host/$wasm.gz" ] || expect "wasm module encoding" "$(header Content-Encoding)" "gzip"
fi

expect "product service worker" "$(ask "example.$domain" /host-sw.js)" 200
expect "product service worker scope" "$(header Service-Worker-Allowed)" "/"
expect "product shell" "$(ask "example.$domain" /a/deep/path)" 200
cmp -s "$work/b" "$release/site/host/index.html" || fail "a product path is not host/index.html"

expect "sandbox page" "$(ask "example.app.$domain" /)" 200
expect "sandbox framing" "$(header Content-Security-Policy)" "frame-ancestors $domain *.$domain *.app.$domain"
cmp -s "$work/b" "$release/site/app/index.html" || fail "the sandbox page is not app/index.html"

expect "unknown host" "$(ask unknown.example.invalid /)" 404
