# shellcheck shell=sh
# Sourced by the container entrypoints (scanner and dashboard) while still
# root: pick an unprivileged uid/gid, give it the writable paths, then the
# caller drops privileges (setpriv / su-exec).
#
# uid/gid: PUID/PGID if set; otherwise the owner of the first existing hint
# path that is not root (on Linux, bind mounts like ./hawk-scanner/data and
# .env belong to the host user, who keeps owning and editing them);
# otherwise 10001. On Docker Desktop / Colima bind mounts appear root-owned
# and chown is a no-op there, but they stay writable for any uid.

poirot_pick_ids() {
    if [ -n "${PUID:-}" ]; then
        RUN_UID=$PUID
        RUN_GID=${PGID:-$PUID}
        return 0
    fi
    for p in "$@"; do
        [ -e "$p" ] || continue
        u=$(stat -c %u "$p")
        if [ "$u" != 0 ]; then
            RUN_UID=$u
            RUN_GID=$(stat -c %g "$p")
            return 0
        fi
    done
    RUN_UID=10001
    RUN_GID=10001
}

# Directories the service writes to (created if missing, chowned recursively).
poirot_own_dirs() {
    for d in "$@"; do
        mkdir -p "$d"
        chown -R "$RUN_UID:$RUN_GID" "$d" 2>/dev/null || true
    done
}

# Files the service rewrites; only taken over when they are root-owned
# (left by earlier root containers), never from another user.
poirot_own_files_if_root() {
    for f in "$@"; do
        if [ -e "$f" ] && [ "$(stat -c %u "$f")" = 0 ]; then
            chown "$RUN_UID:$RUN_GID" "$f" 2>/dev/null || true
        fi
    done
}
