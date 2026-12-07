#!/bin/sh
# backup.sh — BizLens AI PostgreSQL Backup Script (Fase 6)
#
# Ejecutado diariamente por el contenedor db_backup.
# Crea un dump comprimido con timestamp y elimina backups de más de 7 días.
#
# Variables requeridas (desde docker-compose env):
#   POSTGRES_HOST, POSTGRES_USER, POSTGRES_DB, POSTGRES_PASSWORD (via PGPASSWORD)
#   BACKUP_RETENTION_DAYS (default: 7)

set -e

BACKUP_DIR="${BACKUP_DIR:-/backups}"
HOST="${POSTGRES_HOST:-db}"
PORT="${POSTGRES_PORT:-5432}"
USER="${POSTGRES_USER:-postgres}"
DB="${POSTGRES_DB:-bizlens}"
RETENTION="${BACKUP_RETENTION_DAYS:-7}"
TIMESTAMP=$(date +"%Y-%m-%d_%H-%M-%S")
FILENAME="bizlens_backup_${TIMESTAMP}.sql.gz"
FILEPATH="${BACKUP_DIR}/${FILENAME}"

mkdir -p "$BACKUP_DIR"

echo "[backup] Iniciando backup de ${DB}@${HOST}:${PORT} → ${FILEPATH}"
START_TS=$(date +%s)

# Dump comprimido directamente (sin archivo intermedio sin comprimir)
pg_dump \
    --host="$HOST" \
    --port="$PORT" \
    --username="$USER" \
    --no-password \
    --format=plain \
    --no-owner \
    --no-privileges \
    "$DB" | gzip -9 > "$FILEPATH"

END_TS=$(date +%s)
DURATION=$((END_TS - START_TS))
SIZE=$(du -sh "$FILEPATH" | cut -f1)

echo "[backup] ✅ Backup completado en ${DURATION}s — tamaño: ${SIZE} — archivo: ${FILENAME}"

# ── Eliminar backups más viejos que RETENTION días ────────────────────────────
echo "[backup] Limpiando backups de más de ${RETENTION} días..."
DELETED=0
find "$BACKUP_DIR" -name "bizlens_backup_*.sql.gz" -mtime +"$RETENTION" | while read -r OLD_FILE; do
    echo "[backup]   Eliminando: $(basename "$OLD_FILE")"
    rm -f "$OLD_FILE"
    DELETED=$((DELETED + 1))
done

# ── Listar backups actuales ───────────────────────────────────────────────────
echo "[backup] Backups disponibles:"
ls -lh "$BACKUP_DIR"/bizlens_backup_*.sql.gz 2>/dev/null || echo "[backup]   (ninguno)"
echo "[backup] Fin del proceso."
