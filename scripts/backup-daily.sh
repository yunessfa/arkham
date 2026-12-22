#!/bin/sh
# Daily database and media backup, run by cron. Keeps 14 days in backups/daily.
set -eu
umask 077
cd "$(dirname "$0")/.."
dir=backups/daily
mkdir -p "$dir"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
trap 'rm -f "$dir"/*.part' EXIT
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$dir/database-$stamp.dump.part"
docker compose exec -T postgres pg_restore --list < "$dir/database-$stamp.dump.part" > /dev/null
docker compose exec -T backend tar -C /app/backend -czf - media > "$dir/media-$stamp.tar.gz.part"
gzip -t "$dir/media-$stamp.tar.gz.part"
mv "$dir/database-$stamp.dump.part" "$dir/database-$stamp.dump"
mv "$dir/media-$stamp.tar.gz.part" "$dir/media-$stamp.tar.gz"
# Old files go only after a new, readable backup exists.
find "$dir" -type f \( -name 'database-*.dump' -o -name 'media-*.tar.gz' \) -mtime +14 -delete
echo "Backup created: $stamp"
