#!/bin/sh
# frontend-entrypoint.sh
# Siempre corre como root para corregir permisos del volumen Windows,
# luego limpia el caché de Vite y lanza el dev server.

echo "[Entrypoint Frontend] Corrigiendo permisos de node_modules..."
chown -R appuser:appgroup /app/node_modules 2>/dev/null || true

echo "[Entrypoint Frontend] Limpiando cache de Vite (evita 504 Outdated Optimize Dep)..."
rm -rf /app/node_modules/.vite 2>/dev/null || true

echo "[Entrypoint Frontend] Iniciando Vite dev server con --force como appuser..."
exec gosu appuser npm run dev -- --host 0.0.0.0 --port 5173 --force
