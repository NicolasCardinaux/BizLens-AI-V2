# ── Stage 1: Build ────────────────────────────────────────────────────────────
# Compila el frontend React/Vite. Genera el directorio /app/dist/
FROM node:20-alpine AS builder

WORKDIR /app

# Instalar dependencias primero (aprovecha cache de Docker si package.json no cambió)
COPY package*.json ./
RUN npm ci --prefer-offline

# Copiar código fuente y compilar
COPY . .
RUN npm run build

# ── Stage 2: Serve (producción) ───────────────────────────────────────────────
# Imagen final: solo Nginx + los archivos estáticos compilados.
# Tamaño: ~25MB vs ~600MB del builder.
FROM nginx:1.27-alpine AS server

# Copiar los assets compilados
COPY --from=builder /app/dist /usr/share/nginx/html

# Copiar configuración Nginx optimizada para SPA
COPY nginx.conf /etc/nginx/conf.d/default.conf

# ── SEGURIDAD: Nginx ya corre como nobody por defecto en Alpine ───────────────
# Exponer puerto 80
EXPOSE 80

# ── HEALTHCHECK ───────────────────────────────────────────────────────────────
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://localhost:80 > /dev/null 2>&1 || exit 1

CMD ["nginx", "-g", "daemon off;"]
