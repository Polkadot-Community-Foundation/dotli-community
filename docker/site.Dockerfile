# The website's release image: nginx serving one checked build of the three apps, with the site's
# routes and headers (nginx/nginx.site.conf.template), behind the website's load balancer. Built by
# the publish workflows from the build job's artifact, never from source here, so nothing of the
# build toolchain is in it (.github/scripts/site-image-build.sh stages the context).
#
# Run read-only as its user, with /tmp as the only writable path:
#   docker run --read-only --tmpfs /tmp:mode=1777 --cap-drop ALL --security-opt no-new-privileges -p 8080:8080 <image>
#
# Context: site/ (host/, app/, protocol/ with their .gz siblings), manifest.sha256 (the build's),
# nginx.site.conf.template and snippets/ (nginx/snippets/).

FROM ghcr.io/nginx/nginx-unprivileged:1.30.8-alpine@sha256:6d0c064fead7c19190cfaefb10a39281936be40cf2420da36596c74b4ebd82fd

ARG DOMAIN

USER root

# The image's own entrypoint edits /etc/nginx at start, which a read-only root refuses: nginx
# runs directly with the configuration rendered here. The official image has no brotli module,
# and no .br sibling is in the release. The template is mounted for the one step that renders it,
# and that step gets a /tmp of its own, so that what `nginx -t` writes there (its pid file and
# temporary directories) never reaches a layer: the layers on top of the base hold only
# /etc/nginx/nginx.conf, /etc/nginx/snippets and /srv/dotli (the release check compares them file
# by file).
COPY snippets/ /etc/nginx/snippets/
RUN --mount=type=bind,source=nginx.site.conf.template,target=/run/nginx.site.conf.template \
    --mount=type=tmpfs,target=/tmp \
    case "$DOMAIN" in *[!a-z0-9.-]* | "") echo "DOMAIN must be a lower case DNS name" >&2; exit 1 ;; esac \
 && envsubst '${DOMAIN}' < /run/nginx.site.conf.template > /etc/nginx/nginx.conf \
 && rm -rf /etc/nginx/conf.d /etc/nginx/templates \
 && printf 'gzip_static on;\n' > /etc/nginx/snippets/dotli-precompressed.conf \
 && nginx -t

# Owned by root, so nginx's user cannot change what it serves (site-image-check.sh also refuses
# anything writable by others).
COPY --chown=root:root site/ /srv/dotli/
COPY --chown=root:root manifest.sha256 /srv/dotli/manifest.sha256

# A high id of its own rather than the base's 101: on the site's VMs a firewall rule refuses this
# user at the metadata server, and no host service runs under it. It needs no account: nginx
# switches no user, reads files readable by all and writes only under /tmp.
USER 10101
EXPOSE 8080
ENTRYPOINT ["nginx", "-g", "daemon off;"]
