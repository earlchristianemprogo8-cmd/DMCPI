FROM php:8.3-cli

RUN apt-get update \
    && apt-get install -y --no-install-recommends libpq-dev \
    && docker-php-ext-install pdo_pgsql \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /var/www/html
COPY . /var/www/html
RUN mkdir -p /var/www/html/uploads && chmod -R 775 /var/www/html/uploads

EXPOSE 8000
CMD ["sh", "-c", "php -S 0.0.0.0:${PORT:-8000} router.php"]
