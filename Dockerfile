# One image: the web app (built by Vite) served by Laravel on Apache, port 80.
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build && mv dist/index.html dist/app.html

FROM composer:2 AS vendor
WORKDIR /app
COPY backend/composer.json backend/composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --ignore-platform-reqs --prefer-dist
COPY backend/ ./
RUN composer dump-autoload --no-dev --optimize --no-scripts

FROM php:8.3-apache
RUN apt-get update \
    && apt-get install -y --no-install-recommends default-mysql-client libfreetype6-dev libicu-dev libjpeg62-turbo-dev libpng-dev libwebp-dev libzip-dev \
    && docker-php-ext-configure gd --with-freetype --with-jpeg --with-webp \
    && docker-php-ext-install -j"$(nproc)" gd intl opcache pdo_mysql zip \
    && rm -rf /var/lib/apt/lists/* \
    && a2enmod rewrite headers expires
COPY deploy/apache.conf /etc/apache2/sites-available/000-default.conf
COPY deploy/php.ini /usr/local/etc/php/conf.d/app.ini
COPY deploy/entrypoint.sh /usr/local/bin/entrypoint
WORKDIR /var/www/html
COPY --from=vendor /app ./
COPY --from=web /web/dist ./public
RUN chmod +x /usr/local/bin/entrypoint && rm -f .env && chown -R www-data:www-data storage bootstrap/cache
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD php -r 'exit(@file_get_contents("http://127.0.0.1/up") === false ? 1 : 0);'
ENTRYPOINT ["entrypoint"]
CMD ["apache2-foreground"]
