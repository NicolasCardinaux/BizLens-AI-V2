#!/bin/sh
# restore.sh — BizLens AI PostgreSQL Restore Script (Fase 6)
#
# Uso:
#   ./scripts/restore.sh bizlens_backup_2026-08-12_03-00-00.sql.gz
#
# ⚠️  ATENCIÓN: Este script ELIMINA todos los datos actuales y los reemplaza
#     con los del backup. Úsalo solo en casos de emergencia.

set -e

BACKUP_DIR="${BACKUP_DIR:-./backups}"
HOST="${POSTGRES_HOST:-127.0.0.1}"
PORT="${POSTGRES_PORT:-5433}"   # Puerto local expuesto en docker-compose
USER="${POSTGRES_USER:-postgres}"
DB="${POSTGRES_DB:-bizlens}"

# ── Validar argumento ─────────────────────────────────────────────────────────
if [ -z "$1" ]; then
    echo "❌ Error: Debes especificar el archivo de backup."
    echo ""
    echo "Uso:   $0 <nombre_del_backup.sql.gz>"
    echo "Ejemplo: $0 bizlens_backup_2026-08-12_03-00-00.sql.gz"
    echo ""
    echo "Backups disponibles:"
    ls -lht "${BACKUP_DIR}"/bizlens_backup_*.sql.gz 2>/dev/null || echo "  (ninguno en ${BACKUP_DIR})"
    exit 1
fi

BACKUP_FILE="${BACKUP_DIR}/$1"

if [ ! -f "$BACKUP_FILE" ]; then
    echo "❌ Error: Archivo no encontrado: ${BACKUP_FILE}"
    exit 1
fi

# ── Confirmación manual ───────────────────────────────────────────────────────
echo ""
echo "⚠️  ADVERTENCIA: Esta operación va a:"
echo "   1. Eliminar TODOS los datos actuales de la base '${DB}'"
echo "   2. Restaurar desde: $(basename "$BACKUP_FILE")"
echo ""
printf "¿Confirmás la restauración? Escribí 'SI' para continuar: "
read -r CONFIRM

if [ "$CONFIRM" != "SI" ]; then
    echo "Restauración cancelada."
    exit 0
fi

echo ""
echo "[restore] Iniciando restauración desde $(basename "$BACKUP_FILE")..."
START_TS=$(date +%s)

# Terminar conexiones activas
PGPASSWORD="${POSTGRES_PASSWORD}" psql \
    --host="$HOST" --port="$PORT" --username="$USER" \
    --dbname=postgres \
    --command="SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='${DB}' AND pid <> pg_backend_pid();" \
    > /dev/null 2>&1 || true

# Recrear la base de datos
PGPASSWORD="${POSTGRES_PASSWORD}" psql \
    --host="$HOST" --port="$PORT" --username="$USER" \
    --dbname=postgres \
    --command="DROP DATABASE IF EXISTS ${DB}; CREATE DATABASE ${DB};"

# Restaurar desde el backup comprimido
gunzip -c "$BACKUP_FILE" | PGPASSWORD="${POSTGRES_PASSWORD}" psql \
    --host="$HOST" --port="$PORT" --username="$USER" \
    --dbname="$DB" \
    --quiet

END_TS=$(date +%s)
DURATION=$((END_TS - START_TS))

echo "[restore] ✅ Restauración completada en ${DURATION}s"
echo "[restore] Reiniciá los contenedores para que la app reconecte: docker compose restart backend celery_worker"
