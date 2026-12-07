#!/bin/bash
# entrypoint.sh — BizLens AI Enterprise
# Espera la BD, aplica migraciones y levanta el servidor.
# En PRODUCCIÓN: gunicorn multi-worker
# En DESARROLLO: el docker-compose.override.yml sobreescribe este CMD con uvicorn --reload

set -e  # Abortar en cualquier error

echo "[Entrypoint] Esperando que la base de datos esté lista..."
for i in $(seq 1 20); do
    python -c "
import psycopg2, os, sys
try:
    conn = psycopg2.connect(os.environ.get('DATABASE_URL', ''))
    conn.close()
    sys.exit(0)
except Exception:
    sys.exit(1)
" && break || echo "[Entrypoint] BD no disponible, reintentando ($i/20)..."
    sleep 2
done

echo "[Entrypoint] Aplicando migraciones de Alembic..."
if ! alembic upgrade head; then
    echo "[Entrypoint] ERROR CRÍTICO: Las migraciones de Alembic fallaron. Abortando inicio."
    exit 1
fi
echo "[Entrypoint] Migraciones aplicadas exitosamente."

# Número de workers: configurable via env, default 2
# Fórmula recomendada para un VPS: (2 * nproc) + 1, pero 2 es conservador para 1-2 vCPUs
WORKERS=${WORKERS:-2}
APP_ENV=${APP_ENV:-production}

echo "[Entrypoint] Iniciando servidor BizLens AI (workers=$WORKERS, env=$APP_ENV)..."

exec gunicorn app.main:app \
    --worker-class uvicorn.workers.UvicornWorker \
    --workers "$WORKERS" \
    --bind 0.0.0.0:8000 \
    --timeout 120 \
    --keepalive 5 \
    --max-requests 1000 \
    --max-requests-jitter 100 \
    --access-logfile - \
    --error-logfile - \
    --log-level "${LOG_LEVEL:-info}" \
    --access-logformat '{"time":"%(t)s","method":"%(m)s","path":"%(U)s","query":"%(q)s","status":%(s)s,"bytes":%(b)s,"duration_ms":%(D)s,"worker":"%(p)s"}'
