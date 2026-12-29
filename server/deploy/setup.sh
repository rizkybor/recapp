#!/usr/bin/env bash
# Penyiapan pertama di VPS, dijalankan sebagai root: setup.sh <domain> <port>
# Hanya membuat hal baru bernama "recapp". Berhenti bila ada yang bentrok.
set -euo pipefail
domain=$1 port=$2 here=$(cd "$(dirname "$0")" && pwd)
node_version=v22.21.1
base=/opt/recapp
site=/etc/nginx/sites-available/recapp.conf
stop() { echo "BERHENTI: $*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || stop "jalankan sebagai root"
[[ ! -e $base ]] || stop "$base sudah ada"
[[ ! -e /etc/systemd/system/recapp.service ]] || stop "layanan recapp sudah ada"
[[ ! -e $site ]] || stop "$site sudah ada"
! ss -Hltn "sport = :$port" | grep -q . || stop "port $port sudah dipakai"
! grep -RqsF "$domain" /etc/nginx/sites-enabled /etc/nginx/conf.d || stop "$domain sudah ada di nginx"
nginx -t || stop "konfigurasi nginx yang lama sudah bermasalah; perbaiki dulu"

case $(uname -m) in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) stop "arsitektur tidak didukung" ;; esac
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
file=node-$node_version-linux-$arch.tar.xz
curl -fsSL -o "$work/$file" "https://nodejs.org/dist/$node_version/$file"
curl -fsSL "https://nodejs.org/dist/$node_version/SHASUMS256.txt" | grep " $file\$" | (cd "$work" && sha256sum -c -)

id recapp >/dev/null 2>&1 || useradd --system --home-dir $base --shell /usr/sbin/nologin recapp
install -d -m 755 $base $base/node $base/releases
install -d -m 750 -g recapp $base/shared
tar -xJf "$work/$file" -C $base/node --strip-components=1
install -m 640 -g recapp /dev/null $base/shared/.env
printf 'PORT=%s\n' "$port" > $base/shared/.env

install -m 644 "$here/recapp.service" /etc/systemd/system/recapp.service
systemctl daemon-reload
systemctl enable recapp

sed "s/__DOMAIN__/$domain/; s/__PORT__/$port/" "$here/nginx.conf" > $site
ln -s $site /etc/nginx/sites-enabled/recapp.conf
if ! nginx -t; then rm -f /etc/nginx/sites-enabled/recapp.conf $site; stop "nginx menolak konfigurasi Recapp; sudah dibatalkan"; fi
systemctl reload nginx
echo "Siap. Isi $base/shared/.env, lalu jalankan deploy.sh."
