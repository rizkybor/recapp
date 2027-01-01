#!/usr/bin/env bash
# Dijalankan di VPS oleh deploy.sh: release.sh <nama-rilis>. Hanya menyentuh /opt/recapp dan layanan recapp.
set -euo pipefail
base=/opt/recapp new=$base/releases/$1
export PATH=$base/node/bin:$PATH
port=$(sed -n 's/^PORT=//p' $base/shared/.env)
filled() { grep -qE "^$1=.+" $base/shared/.env; }
require() { filled "$1" || { echo "$1 belum diisi di $base/shared/.env" >&2; exit 1; }; }
require DEEPGRAM_API_KEY
(cd "$new" && npm ci --omit=dev --no-audit --no-fund)
chown -R root:root "$new"

# Folder data, di luar rilis. Layanan diperbarui hanya bila berkasnya berubah.
if ! cmp -s "$new/deploy/recapp.service" /etc/systemd/system/recapp.service; then
  install -m 644 "$new/deploy/recapp.service" /etc/systemd/system/recapp.service
  systemctl daemon-reload
fi
install -m 755 "$new/deploy/recapp-admin" /usr/local/sbin/recapp-admin

# Alamat IP asli dibutuhkan untuk membatasi percobaan masuk. Hanya berkas nginx milik Recapp yang disentuh.
site=/etc/nginx/sites-available/recapp.conf
if ! grep -q X-Real-IP $site; then
  cp -p $site $base/recapp.conf.lama
  sed -i 's/^\( *\)proxy_set_header Host \$host;/&\n\1proxy_set_header X-Real-IP $remote_addr;/' $site
  if nginx -t 2>/dev/null; then systemctl reload nginx; else cp -p $base/recapp.conf.lama $site; echo "nginx menolak perubahan; dikembalikan." >&2; exit 1; fi
fi

healthy() {
  for _ in $(seq 15); do
    # 401 berarti server hidup dan meminta login.
    [[ $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/v1/status") == 401 ]] && return 0
    sleep 1
  done
  return 1
}
old=$(readlink $base/current || true)
ln -sfn "$new" $base/current
systemctl restart recapp || true
if ! healthy; then
  echo "Versi baru tidak sehat." >&2
  journalctl -u recapp -n 20 --no-pager >&2
  if [[ -n $old ]]; then ln -sfn "$old" $base/current; systemctl restart recapp; echo "Dikembalikan ke $(basename "$old")." >&2; fi
  exit 1
fi
# Simpan lima rilis terakhir.
find $base/releases -mindepth 1 -maxdepth 1 -type d | sort -r | tail -n +6 | xargs -r rm -rf --
echo "Aktif: $1"
