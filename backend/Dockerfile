FROM python:3.11-slim

WORKDIR /app

# Dependencias del sistema + fuentes tipográficas para matplotlib
# Sin esto, los caracteres con tildes (Producción, Almacén) salen como □□□ en PPTX/PDF
RUN apt-get update && apt-get install -y \
    libpq-dev \
    gcc \
    fonts-dejavu-core \
    fonts-liberation \
    fontconfig \
    && fc-cache -fv \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Limpiar cache de matplotlib para que detecte las nuevas fuentes tipográficas
RUN python -c "import matplotlib; print('matplotlib:', matplotlib.__version__)" 2>/dev/null || true
RUN find /root/.cache/matplotlib -name '*.json' -delete 2>/dev/null || true

# Hacer ejecutable el entrypoint
RUN chmod +x /app/entrypoint.sh

# ── SEGURIDAD: Crear y usar usuario no-root ──────────────────────────────────
# Si un atacante explota una vulnerabilidad, no obtiene acceso root al contenedor.
RUN groupadd --gid 1001 appgroup && \
    useradd --uid 1001 --gid appgroup --shell /bin/bash --create-home appuser

# Crear directorios de uploads y darle ownership al usuario de la app
RUN mkdir -p /app/uploads /app/stored_files && \
    chown -R appuser:appgroup /app

USER appuser

# ── HEALTHCHECK: Docker puede detectar si el servidor está vivo ───────────────
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')" || exit 1

# El entrypoint espera la BD, aplica migraciones Alembic y levanta uvicorn
CMD ["/app/entrypoint.sh"]

