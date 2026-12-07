[![CI — BizLens AI](https://github.com/NicolasCardinaux/BizLens-AI-V2/actions/workflows/ci.yml/badge.svg)](https://github.com/NicolasCardinaux/BizLens-AI-V2/actions/workflows/ci.yml)

# 🏭 BizLens AI — Plataforma SaaS de Inteligencia Operativa Industrial

> **Proyecto de Graduación / Tesina de Licenciatura en Sistemas de Información**  
> **Autor:** Nicolás Cardinaux  
> **Repositorio:** `NicolasCardinaux/BizLens-AI-V2`  
> **Última actualización:** Diciembre 2026 (v2.0.0-tesina)  

---

## 📌 1. ¿Qué es BizLens AI?

**BizLens AI** es una solución SaaS Enterprise diseñada para la digitalización, ingesta inteligente y análisis de datos operativos para PyMEs industriales. 

Permite procesar planillas operativas complejas de planta (Excel, CSV) utilizando Inteligencia Artificial multimodal (Google Gemini) y un motor determinista de **Memoria de Patrones**, extrayendo métricas, detectando anomalías, generando KPIs en tiempo real, dashboards interactivos y reportes ejecutivos automatizados.

### 👥 Modelo de Roles y Flujo Operativo en Planta
El sistema implementa un control de acceso basado en roles (**RBAC**) estricto para adaptarse a la jerarquía de una fábrica:
* **👷 Operario de Planta (`operario` / `viewer`):**
  * **Experiencia restringida y enfocada:** No tiene acceso a datos financieros sensibles, márgenes ni balances.
  * **Bandeja de Envíos:** En la sección `/archivos`, únicamente puede subir partes de turno o planillas con descripción y nivel de prioridad (*Alta, Media, Normal*).
  * **Seguridad:** Solo visualiza el estado de sus propios envíos (*Pendiente de revisión, Aceptado por Gerencia, Rechazado, Procesado*) y puede cancelar envíos pendientes. No puede descargar ni previsualizar archivos de otros usuarios.
* **👔 Gerente / Administrador (`gerente` / `admin`):**
  * **Bandeja de Archivos Recibidos:** Recibe alertas y notificaciones con badges visuales en Topbar y Sidebar ante nuevos envíos de operarios. Puede **Aceptar** (mueve a borrador de trabajo), **Rechazar** o **Procesar con IA** directamente.
  * **Espacio de Trabajo (Drafts):** Planillas listas para auditar e ingresar a la base de datos.
  * **Historial de Procesados:** Registro de todas las cargas consolidadas con diagnósticos de calidad.
  * **Dashboards y KPIs:** Análisis de producción, finanzas, ventas y logística con modales explicativos interactivos.
  * **Chat IA Empresarial:** Asistente conversacional RAG que responde consultas cruzando los datos del negocio.
* **👑 Superadministrador Global (`superadmin_global`):**
  * Gestión multi-tenant, alta de empresas, auditoría global y métricas del sistema.

---

## 🛠️ 2. Stack Tecnológico

| Capa | Tecnologías Clave |
| :--- | :--- |
| **Backend** | Python 3.11, **FastAPI**, **SQLAlchemy 2.0**, Alembic, Pydantic v2 |
| **Base de Datos** | **PostgreSQL 16** con extensión **pgvector** para embeddings |
| **Colas & Workers** | **Celery**, **Redis 7** (tareas asíncronas de ETL y notificaciones) |
| **Inteligencia Artificial** | **Google Gemini** (`gemini-2.5-flash`, `2.0-flash`), LangChain, Ollama fallback local |
| **Frontend** | **React 18**, **TypeScript**, **Vite**, **Tailwind CSS**, TanStack Query v5 |
| **Visualización** | Recharts, Framer Motion, Lucide Icons, html2pdf.js |
| **Infraestructura** | **Docker Compose**, Nginx, GitHub Actions CI/CD |
| **Internacionalización** | Soporte completo multi-idioma (Español, Inglés, Portugués) |

---

## 🚀 3. Puesta en Marcha en una Nueva PC

### Prerrequisitos
* **Docker Desktop** instalado y en ejecución.
* **Git** configurado.
* **Node.js 18+** y **npm** (para desarrollo frontend fuera de contenedor).
* **Python 3.11+** (opcional, si se quiere ejecutar el backend localmente sin Docker).

### Paso 1: Clonar el repositorio
```bash
git clone https://github.com/NicolasCardinaux/BizLens-AI-V2.git
cd BizLens-AI-V2
```

### Paso 2: Configurar Variables de Entorno
Copia el archivo de ejemplo para generar el `.env` local:
```bash
cp .env.example .env
```
*(Asegúrate de colocar tu `GEMINI_API_KEY` en el `.env` para habilitar el motor de IA).*

### Paso 3: Levantar la Infraestructura (Docker)
Desde la raíz del proyecto, ejecuta:
```bash
docker compose up -d
```
Esto levantará los siguientes servicios:
* `bizlens_db` (PostgreSQL + pgvector en puerto interno 5432)
* `bizlens_redis` (Redis 7 en puerto 6379)
* `bizlens_backend` (FastAPI en `http://localhost:8000`)
* `bizlens_celery` (Worker asíncrono para procesamiento ETL)

### Paso 4: Levantar el Frontend (Modo Desarrollo)
Para desarrollo ágil con Hot-Reload:
```bash
cd frontend
npm install
npm run dev
```
* **Frontend:** `http://localhost:5173`
* **API Docs (Swagger):** `http://localhost:8000/docs`

### 🔑 Credenciales de Prueba por Defecto
* **Gerente:** `admin@bizlens.com` / `admin123`
* **Operario:** `operario@bizlens.com` / `operario123` (o crear desde la administración de usuarios)

---

## 🧭 4. Reglas Técnicas y Trampas Críticas (⚠️ Leer antes de modificar código)

1. **Proxy de Modelos (`backend/app/models/` vs `backend/app/models.py`):**
   * Existe un archivo `backend/app/models.py` (con los modelos de SQLAlchemy) y una carpeta `backend/app/models/` (con mixins de auditoría).
   * Para evitar colisiones en Python, `backend/app/models/__init__.py` actúa como un proxy inteligente mediante `importlib`.
   * **REGLA:** **NO alterar `backend/app/models/__init__.py` ni mover `models.py`**. Si agregas nuevos campos a la base de datos, agrégalos directamente en `models.py`.

2. **Atributo del Rol de Usuario (`user.role`):**
   * En el modelo SQLAlchemy `User`, el campo de rol se llama **`role`** (en inglés), **NO** `rol`.
   * En el pasado, llamadas a `current_user.rol` provocaban errores 500 y bloqueos de CORS. Siempre usar `user.role` tanto en backend como en frontend.

3. **Capa de Servicios Frontend y Auth Registry:**
   * Las peticiones HTTP en el frontend se hacen a través de `frontend/src/services/api.ts` o `useAuth().apiFetch`.
   * Utiliza el patrón Registry para evitar dependencias circulares entre el contexto de autenticación y los hooks de TanStack Query (`useQueries.ts`).

4. **Sincronización en Tiempo Real de Archivos (Event Bus):**
   * Cuando se sube, acepta, rechaza o elimina un archivo, se dispara el evento custom:
     ```typescript
     window.dispatchEvent(new CustomEvent('files-updated'));
     ```
   * Tanto el `Sidebar.tsx` como el `Topbar.tsx` escuchan este evento para actualizar instantáneamente los contadores y badges de notificación roja sin necesidad de recargar la página.

5. **Memoria de Patrones de Excel (`pattern_engine.py`):**
   * Antes de enviar una planilla al LLM, el sistema calcula un hash determinista de la estructura de columnas y tipos de datos.
   * Si el formato ya fue aprendido previamente, reutiliza el mapeo en milisegundos sin consumir tokens de la API de Google Gemini.

---

## 📂 5. Estructura del Proyecto

```text
BizLens-AI-V2/
├── docker-compose.yml              # Orquestación de contenedores Docker
├── .env.example                    # Plantilla de variables de entorno
├── README.md                       # Este documento de arquitectura
│
├── backend/
│   ├── app/
│   │   ├── main.py                 # Punto de entrada FastAPI y montaje de routers
│   │   ├── models.py               # Modelos SQLAlchemy (Tenant, User, StoredFile, etc.)
│   │   ├── models/                 # Proxy de importación y mixins
│   │   ├── routers/                # Endpoints REST (files, auth, kpi, chat, webhooks, etc.)
│   │   │   ├── files_router.py     # Gestión de archivos, borradores y bandeja de operarios
│   │   │   └── ...
│   │   ├── services/               # Lógica de negocio (ai_service, etl_service, pattern_engine)
│   │   ├── repositories/           # Capa de acceso a datos desacoplada
│   │   └── prompts/                # Prompts estructurados para Gemini
│   ├── alembic/                    # Migraciones de base de datos
│   └── Dockerfile                  # Contenedor backend optimizado
│
├── frontend/
│   ├── src/
│   │   ├── components/             # Componentes UI (Sidebar, Topbar, Modales KPI)
│   │   ├── pages/
│   │   │   ├── GestionArchivosPage.tsx # Bandeja de Archivos Recibidos, Drafts y Procesados
│   │   │   ├── DashboardPage.tsx       # Tableros ejecutivos y gráficos en tiempo real
│   │   │   ├── IngestaPage.tsx         # Motor de subida y previsualización interactiva
│   │   │   └── ...
│   │   ├── contexts/               # AuthContext y manejo de sesión
│   │   ├── hooks/                  # Custom hooks (useQueries, useMediaQuery)
│   │   └── services/               # Clientes API tipados
│   └── Dockerfile                  # Contenedor frontend con Nginx
│
├── docs/                           # Documentación de arquitectura técnica
└── scripts/                        # Scripts de respaldo y restauración
```
