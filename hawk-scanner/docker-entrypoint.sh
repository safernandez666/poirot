#!/bin/sh
# Scanner image entrypoint: prepare writable paths as root, then run the
# command (scanner service, one-off scan, demo seeders) as an unprivileged
# user. If the container already starts as non-root (e.g. Kubernetes
# runAsUser), run the command as is.
set -e

if [ "$(id -u)" = 0 ]; then
    . /app/docker-privdrop.sh
    poirot_pick_ids /app/data /app/connection.yml
    poirot_own_dirs /app/data /app/sources /app/alerts /tmp/poirot-home
    poirot_own_files_if_root /app/connection.yml /app/fingerprint.yml
    export HOME=/tmp/poirot-home
    exec setpriv --reuid="$RUN_UID" --regid="$RUN_GID" --clear-groups -- "$@"
fi
exec "$@"
