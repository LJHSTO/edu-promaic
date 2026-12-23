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
  local -a db=()
  if [[ -e /etc/$name/postgres.json ]]; then
    db=(-p "LoadCredential=postgres.json:/etc/$name/postgres.json" -p "Environment=PROMAIC_PG_FILE=/run/credentials/$unit.service/postgres.json")
  elif [[ -e /etc/systemd/system/$name.service.d/platform-postgres.conf ]]; then
    echo '缺少 PostgreSQL 连接配置，已停止。' >&2
    return 1
  fi
  systemd-run -q --wait --collect --pipe --unit="$unit" \
    -p User="$name" -p DynamicUser=yes -p StateDirectory="$name" -p StateDirectoryMode=0700 \
    -p NoNewPrivileges=yes -p UMask=0077 -p PrivateTmp=yes -p ProtectSystem=strict \
    "${db[@]}" -p WorkingDirectory="$prefix/current" -p LoadCredential="master:/etc/$name/master" \
    -p "Environment=PROMAIC_MASTER_FILE=/run/credentials/$unit.service/master" \
    -p "Environment=PROMAIC_DATA=/var/lib/$name" "$node" code/backend/platform/manage.js "$@"
}

case "${1-}" in
  init-pg)
    manage_classroom init-pg
    ;;
  migrate-pg)
    [[ $# == 2 && "$2" =~ ^[a-zA-Z0-9_-]+\.sqlite$ ]] || { echo '请指定服务数据目录内的 SQLite 快照文件名。' >&2; exit 2; }
    manage_classroom migrate-pg "/var/lib/$name/$2"
    ;;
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
    env -u PROMAIC_PG_FILE PROMAIC_DATA="$target" PROMAIC_MASTER_FILE="/etc/$name/master" "$node" code/backend/platform/manage.js verify
    sha256sum "$target/campus.sqlite"
    ;;
  *)
    echo '用法: platform-admin.sh verify | codes N | backup | init-pg | migrate-pg 备份名.sqlite' >&2
    exit 2
    ;;
esac
