#!/usr/bin/env bash
# Memperbarui server Recapp di VPS: ./deploy/deploy.sh user@host
set -euo pipefail
host=${1:?"Pakai: ./deploy/deploy.sh user@host"}
cd "$(dirname "$0")/.."
npm run typecheck
npm test
name=$(date +%Y%m%d-%H%M%S)
stage=/tmp/recapp-$name
ssh "$host" "mkdir -m 700 $stage"
# .env tidak pernah dikirim; rahasia VPS tetap di /opt/recapp/shared/.env.
COPYFILE_DISABLE=1 tar --no-xattrs -czf - package.json package-lock.json src deploy | ssh "$host" "tar -xzf - -C $stage"
ssh -t "$host" "sudo sh -c 'mv $stage /opt/recapp/releases/$name && chmod 755 /opt/recapp/releases/$name && bash /opt/recapp/releases/$name/deploy/release.sh $name'"
