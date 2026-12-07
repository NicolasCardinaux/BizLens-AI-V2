# BizLens AI — Architecture Reference
> Enterprise Multi-Tenant Business Intelligence Platform  
> Versión 2.0.0-enterprise · Julio 2026

---

## Stack Tecnológico

```
┌─────────────────────────────────────────────────────────────────────┐
│                        BIZLENS AI STACK                             │
├───────────────┬────────────────────────────────────────────────────-┤
│   Frontend    │  React + TypeScript + Vite · Puerto 5173            │
│               │  Tailwind CSS / shadcn-ui                           │
├───────────────┼─────────────────────────────────────────────────────┤
│   Backend     │  FastAPI (Python 3.11) · Puerto 8000                │
│               │  SQLAlchemy · Pydantic · LangChain                  │
├───────────────┼─────────────────────────────────────────────────────┤
│   Workers     │  Celery 5.3 (3 colas: default, reports, etl)        │
│               │  Celery Beat (scheduler periódico)                  │
├───────────────┼─────────────────────────────────────────────────────┤
│   Broker/     │  Redis 7 Alpine · Puerto 6379                       │
│   Cache       │  Modo AOF (persistencia), maxmemory 256mb           │
├───────────────┼─────────────────────────────────────────────────────┤
│   Base de     │  PostgreSQL 16 + pgvector · Puerto 5432             │
│   Datos       │  RLS (Row Level Security) por tenant                │
│               │  Migraciones con Alembic                            │
├───────────────┼─────────────────────────────────────────────────────┤
│   IA          │  Google Gemini (cloud) · Ollama (local, opcional)   │
│               │  LangChain SQL Agent + RAG (pgvector)               │
└───────────────┴─────────────────────────────────────────────────────┘
```

---

## Arquitectura Multi-Tenant

```
Request HTTP
    │
    ▼
[TenantMiddleware]
  Extrae tenant_id del JWT payload
  Setea ContextVar _tenant_id_ctx
    │
    ▼
[get_db()]
  Abre sesión PostgreSQL
  Ejecuta: SET LOCAL app.current_tenant = '{tenant_id}'
    │
    ▼
[Row Level Security — PostgreSQL]
  Cada tabla tiene policies que filtran automáticamente
  por current_setting('app.current_tenant')
  → El tenant A nunca ve datos del tenant B
```

---

## Estructura de Directorios

```
backend/
├── app/
│   ├── main.py                  # Punto de entrada — CORS, middleware, routers
│   ├── database.py              # Engine, SessionLocal, RLS context var
│   ├── models.py                # Todos los modelos SQLAlchemy
│   ├── schemas.py               # Schemas Pydantic (request/response)
│   ├── auth.py                  # JWT, password hashing (Argon2/bcrypt), blacklist
│   ├── crud.py                  # Operaciones CRUD genéricas
│   │
│   ├── core/
│   │   ├── config.py            # Configuración centralizada (pydantic-settings)
│   │   ├── cache.py             # Redis cache layer (con graceful fallback)
│   │   └── exceptions.py       # Global exception handlers
│   │
│   ├── middleware/
│   │   ├── rate_limiter.py      # Rate limiting en memoria (10 logins/15min)
│   │   ├── tenant_middleware.py # Extrae tenant_id del JWT
│   │   └── logging_middleware.py# JSON logging + X-Request-ID
│   │
│   ├── routers/                 # Un router = un dominio de negocio
│   │   ├── auth_router.py       # Login, logout, refresh, 2FA placeholder
│   │   ├── users_router.py      # CRUD usuarios, stats, reset password
│   │   ├── ingestion_router.py  # Upload, preprocess, process_sheets, ETL queue
│   │   ├── staging_router.py    # Validación staging (approve/reject)
│   │   ├── dashboard_router.py  # Stats del dashboard
│   │   ├── kpi_router.py        # KPIs, Intelligence, Cost Engine
│   │   ├── chat_router.py       # Chat IA con sesiones persistentes
│   │   ├── reports_router.py    # PDF, PPTX básico, PPTX Premium
│   │   ├── files_router.py      # Repositorio de archivos (StoredFiles)
│   │   ├── data_router.py       # Explorador de datos (FactProduccion, FactFinanzas)
│   │   ├── config_router.py     # Configuración de IA (Fernet encryption)
│   │   ├── admin_router.py      # Panel admin cross-tenant (superadmin)
│   │   ├── onboarding_router.py # Registro corporativo, invitaciones
│   │   ├── security_router.py   # API Keys, sesiones activas, GDPR export
│   │   ├── dynamic_router.py    # ETL dinámico (FactDinamica, AI schema)
│   │   ├── tenant_router.py     # Gestión de tenants
│   │   ├── parametros_router.py # Parámetros de empresa (umbrales, objetivos)
│   │   └── logs_router.py       # SystemLog viewer
│   │
│   ├── ai/
│   │   ├── guardrails.py        # Detección de prompt injection
│   │   └── sql_agent_wrapper.py # Conexión read-only + whitelist para SQL Agent
│   │
│   ├── tasks/                   # Tareas Celery
│   │   ├── etl_tasks.py         # process_etl_task
│   │   ├── kpi_tasks.py         # snapshot_kpis_task
│   │   └── report_tasks.py      # generate_pptx_task, generate_pdf_task
│   │
│   ├── celery_app.py            # Configuración Celery (broker Redis, 3 colas)
│   ├── agent.py                 # LangChain Agent (Gemini/Ollama factory)
│   ├── etl_engine.py            # Motor ETL 4 fases (AI + Pandas)
│   ├── kpi_engine.py            # KPI Engine (20+ indicadores)
│   ├── intelligence_engine.py   # Alertas + diagnóstico narrativo
│   └── cost_engine.py           # Costos reales + simulación de escenarios
│
├── alembic/                     # Migraciones de BD versionadas
│   └── versions/
├── tests/                       # Suite de tests pytest
│   ├── conftest.py              # Fixtures (DB SQLite, TestClient, usuarios)
│   ├── test_auth.py             # Login, logout, refresh, blacklist
│   ├── test_users.py            # CRUD usuarios, permisos por rol
│   └── test_security.py        # Guardrails, prompt injection, whitelist tablas
├── requirements.txt
├── Dockerfile
├── entrypoint.sh                # Auto-migración Alembic al iniciar
└── pytest.ini
```

---

## Flujo de Autenticación

```
POST /api/auth/login
    │
    ├─ Verificar IP no bloqueada (RateLimiter)
    ├─ Buscar usuario por email
    ├─ Verificar password (Argon2 o bcrypt legacy)
    ├─ Re-hashear a Argon2 si es bcrypt (migración silenciosa)
    ├─ Obtener todos los tenants del usuario (UserTenant)
    ├─ Seleccionar tenant primario
    ├─ Generar access_token JWT con {sub, role, tenant_id, jti, exp}
    ├─ Generar refresh_token JWT con {sub, exp}
    ├─ Registrar LoginAttempt en BD
    ├─ Crear UserSession activa
    └─ Retornar {access_token, refresh_token, user, tenants, active_tenant_id}

POST /api/auth/logout
    │
    ├─ Decodificar token para extraer jti + exp
    ├─ Calcular TTL restante (exp - now)
    └─ Redis SETEX blacklist:token:{jti} TTL → token revocado

Cada request autenticado (get_current_user):
    │
    ├─ Decodificar JWT
    ├─ Extraer jti
    ├─ Verificar en Redis: ¿is_token_blacklisted(jti)?
    │   └─ Si sí → 401 "Token revocado"
    ├─ Buscar usuario en BD
    └─ Setear user.tenant_id desde el JWT payload
```

---

## Flujo ETL Completo

```
1. UPLOAD (POST /api/upload)
   └─ Guardar archivo en temp/
   └─ Detectar hojas (Excel) o usar "Hoja1" (CSV)
   └─ Retornar {sheets, temp_filename}

2. PREPROCESS (POST /api/preprocess_sheets)
   └─ Para cada hoja: leer 15 primeras filas
   └─ Enviar a Gemini → detectar columnas multi-nivel
   └─ Generar "global context" (qué tipo de empresa produce estos datos)
   └─ Retornar {sheet_columns, proposed_global_context}

3. MAPPING (Frontend)
   └─ Usuario mapea columnas detectadas → campos BizLens
   └─ (maquina, producto, cantidad_producida, fecha, etc.)

4. PROCESS (POST /api/process_sheets)
   └─ Crear CargasHistorial con estado "EN COLA"
   └─ Poner tarea en asyncio.Queue
   └─ Retornar inmediatamente (no bloquear)

5. ETL BACKGROUND (queue_worker)
   └─ ETL Fase 1: Limpiar y normalizar con Pandas
   └─ ETL Fase 2: AI schema detection (¿operaciones? ¿finanzas? ¿rrhh?)
   └─ ETL Fase 3: Insertar en Staging (sin tocar datos oficiales)
   └─ ETL Fase 4: Actualizar estado → "COMPLETADO" o "ERROR"

6. VALIDACIÓN (Frontend → /api/staging/*)
   └─ Usuario revisa registros en staging
   └─ Aprueba → migra a FactProduccion/FactFinanzas (OFICIAL)
   └─ Rechaza → marca como RECHAZADO
```

---

## Motores Analíticos

| Motor | Archivo | Función |
|-------|---------|---------|
| **KPI Engine** | `kpi_engine.py` | Calcula 20+ KPIs (OEE, margen bruto, punto de equilibrio, etc.) |
| **Intelligence Engine** | `intelligence_engine.py` | Genera alertas, diagnóstico narrativo, compara con período anterior |
| **Cost Engine** | `cost_engine.py` | Costo real por unidad, simulación de escenarios, break-even |
| **ETL Engine** | `etl_engine.py` | Procesamiento 4 fases con IA para detección de schema |
| **AI Agent** | `agent.py` | LangChain SQL Agent + RAG + herramientas custom (escenarios, diagnóstico) |

---

## Seguridad

| Capa | Implementación |
|------|---------------|
| **Passwords** | Argon2id (ganador PHC 2015), migración automática desde bcrypt |
| **JWT** | HS256, 60min expiry, `jti` para revocación individual |
| **Token blacklist** | Redis con TTL = tiempo restante del token |
| **Rate limiting** | 10 intentos login / 15min por IP → bloqueo 30min |
| **Multitenancy** | PostgreSQL RLS — imposible ver datos de otro tenant |
| **API Key cifrado** | Fernet (AES-128 CBC + HMAC-SHA256) desde ENCRYPTION_KEY |
| **CORS** | Origins desde `.env` (no wildcard en producción) |
| **AI Guardrails** | 40+ patrones regex de prompt injection + longitud máxima |
| **SQL Agent** | Conexión read-only + whitelist de 12 tablas analíticas |

---

## Cache (Redis)

| Key Pattern | TTL | Descripción |
|------------|-----|-------------|
| `kpis:t{tenant_id}:m{mes}:y{año}` | 300s | Resultado del KPI Engine por período |
| `blacklist:token:{jti}` | TTL restante del JWT | Tokens revocados por logout |

---

## Variables de Entorno Requeridas

```bash
# Base de datos
DATABASE_URL=postgresql://bizlens_app:pass@db:5432/bizlens

# Seguridad
JWT_SECRET_KEY=<key aleatoria larga>
ENCRYPTION_KEY=<Fernet key: python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())">
ALLOWED_ORIGINS=http://localhost:5173,https://mi-dominio.com

# IA
GEMINI_API_KEY=<tu API key de Google AI Studio>

# Redis
REDIS_URL=redis://redis:6379/0
CELERY_BROKER_URL=redis://redis:6379/0
CELERY_RESULT_BACKEND=redis://redis:6379/1
```

---

## Comandos útiles

```bash
# Levantar en desarrollo (con hot reload)
docker compose up

# Solo producción (sin override)
docker compose -f docker-compose.yml up

# Ejecutar tests
cd backend && pytest tests/ -v --tb=short

# Generar nueva migración Alembic
docker compose exec backend alembic revision --autogenerate -m "descripcion"

# Aplicar migraciones
docker compose exec backend alembic upgrade head

# Ver workers Celery activos
docker compose exec celery_worker celery -A app.celery_app inspect active

# Acceder a Redis CLI
docker compose exec redis redis-cli
```
