#!/usr/bin/env bash
set -euo pipefail
umask 027
release=${1:?release required}
[[ $release =~ ^[A-Za-z0-9_-]+$ ]] || { echo 'Invalid release'; exit 1; }
stage=$(cd "$(dirname "$0")" && pwd)
base=/var/www/banya.kiiko.ru
target="$base/releases/$release"
getent passwd kiiko_banya >/dev/null || useradd --system --user-group --home-dir /nonexistent --shell /usr/sbin/nologin kiiko_banya
install -d -m 755 "$base" "$base/releases" "$target"
tar -xzf "$stage/banya-app.tar.gz" -C "$target"
cd "$target"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund
node --check scripts/preview.mjs
npm test
install -d -m 750 -o root -g kiiko_banya /etc/kiiko-banya
install -m 600 -o root -g root "$stage/environment" /etc/kiiko-banya/environment
install -m 640 -o root -g kiiko_banya "$stage/telegram-recipients.json" /etc/kiiko-banya/telegram-recipients.json
install -d -m 750 -o kiiko_banya -g kiiko_banya /var/lib/kiiko-banya/pricing
chown -R root:root "$target"
chmod -R a+rX "$target"
previous=$(readlink "$base/current" || true)
ln -sfn "$target" "$base/current.next"
mv -Tf "$base/current.next" "$base/current"
install -m 644 "$target/deploy/server/kiiko-banya.service" /etc/systemd/system/kiiko-banya.service
systemctl daemon-reload
systemctl enable --now kiiko-banya.service
systemctl restart kiiko-banya.service
healthy=0
for attempt in {1..40}; do
    if curl --max-time 2 -fsS http://127.0.0.1:5181/api/booking-config >/dev/null; then healthy=1; break; fi
    sleep 1
done
if [[ $healthy != 1 ]]; then
    if [[ -n $previous ]]; then ln -sfn "$previous" "$base/current.next"; mv -Tf "$base/current.next" "$base/current"; systemctl restart kiiko-banya.service; fi
    echo 'Banya service did not start'; exit 1
fi
install -d -m 755 /var/log/nginx/banya.kiiko.ru /var/www/letsencrypt
install -m 644 "$target/deploy/server/banya.nginx-limits" /etc/nginx/conf.d/banya-limits.conf
if [[ -s /etc/letsencrypt/live/banya.kiiko.ru/fullchain.pem ]]; then
    install -m 644 "$target/deploy/server/banya.nginx-ssl" /etc/nginx/sites-available/banya.kiiko.ru
else
    install -m 644 "$target/deploy/server/banya.nginx-http" /etc/nginx/sites-available/banya.kiiko.ru
fi
ln -sfn /etc/nginx/sites-available/banya.kiiko.ru /etc/nginx/sites-enabled/banya.kiiko.ru
nginx -t
systemctl reload nginx
certbot certonly --webroot -w /var/www/letsencrypt -d banya.kiiko.ru --non-interactive --agree-tos --keep-until-expiring
install -m 644 "$target/deploy/server/banya.nginx-ssl" /etc/nginx/sites-available/banya.kiiko.ru
nginx -t
systemctl reload nginx
systemctl is-active kiiko-banya.service
systemctl is-active certbot.timer
curl --retry 5 --retry-all-errors --retry-delay 2 --max-time 25 -fsS https://banya.kiiko.ru/api/booking-config >/dev/null
echo 'Banya deployment complete.'
