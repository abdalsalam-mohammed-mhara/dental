#!/bin/sh
# Prepares the application, then runs the container's command.
set -e
cd /var/www/html

if [ -z "$APP_KEY" ]; then
    echo "APP_KEY is empty. Create one with:  docker compose run --rm --no-deps --entrypoint php app artisan key:generate --show" >&2
    exit 1
fi

mkdir -p storage/app/private storage/app/backups storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs
chown -R www-data:www-data storage bootstrap/cache

as_app() { su -s /bin/sh www-data -c "$1"; }

if [ "$RUN_MIGRATIONS" = "true" ]; then
    as_app "php artisan migrate --force"
    as_app "php artisan db:seed --force"
fi
as_app "php artisan config:cache"
as_app "php artisan route:cache"
as_app "php artisan view:cache"

if [ "$1" = "scheduler" ]; then
    exec su -s /bin/sh www-data -c "exec php artisan schedule:work"
fi
exec "$@"
