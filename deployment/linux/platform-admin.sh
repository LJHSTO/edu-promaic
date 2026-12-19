#!/usr/bin/env bash
# Run with sudo on a systemd host. Operate only on the classroom's state directory.
set -euo pipefail
umask 077
name=edu-promaic-platform
prefix=/opt/$name
node=/usr/bin/node
if [[ -x "$prefix/runtime/node" ]]; then node="$prefix/runtime/node"; fi
unit="promaic-task-$(openssl rand -hex 5)"

manage_classroom() {
  systemd-run -q --wait --collect --pipe --unit="$unit" \
    -p User="$name" -p DynamicUser=yes -p StateDirectory="$name" -p StateDirectoryMode=0700 \
    -p NoNewPrivileges=yes -p UMask=0077 -p PrivateTmp=yes -p ProtectSystem=strict \
    -p WorkingDirectory="$prefix/current" -p LoadCredential="master:/etc/$name/master" \
    -p "Environment=PROMAIC_MASTER_FILE=/run/credentials/$unit.service/master" \
    -p "Environment=PROMAIC_DATA=/var/lib/$name" "$node" code/backend/platform/manage.js "$@"
}

case "${1-}" in
  verify)
    manage_classroom verify
    ;;
  codes)
    [[ $# == 2 && $2 =~ ^([1-9][0-9]?|100)$ ]] || { echo '请指定 1 到 100 枚开班码。' >&2; exit 2; }
    manage_classroom codes "$2"
    ;;
  backup)
    dir=/var/backups/$name
    install -d -o root -g root -m 0700 "$dir"
    target=$(mktemp -d "$dir/snapshot-$(date -u +%Y%m%dT%H%M%SZ).XXXXXXXX")
    source="/var/lib/$name/$unit.sqlite"
    manage_classroom backup "$source"
    install -o root -g root -m 0600 "$source" "$target/campus.sqlite"
    rm -- "$source"
    cd "$prefix/current"
    PROMAIC_DATA="$target" PROMAIC_MASTER_FILE="/etc/$name/master" "$node" code/backend/platform/manage.js verify
    sha256sum "$target/campus.sqlite"
    ;;
  *)
    echo '用法: platform-admin.sh verify | codes N | backup' >&2
    exit 2
    ;;
esac
