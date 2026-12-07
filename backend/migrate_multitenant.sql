-- ============================================================
-- BizLens AI - Migración Multi-Tenant
-- Ejecutar UNA SOLA VEZ después de actualizar los modelos
-- Todos los comandos son idempotentes (IF NOT EXISTS / IF EXISTS)
-- ============================================================

-- 1. Crear tabla de tenants (empresas)
CREATE TABLE IF NOT EXISTS tenants (
    id          SERIAL PRIMARY KEY,
    nombre      VARCHAR(255) NOT NULL,
    slug        VARCHAR(100) UNIQUE,
    plan        VARCHAR(50) DEFAULT 'trial',
    ia_engine   VARCHAR(20) DEFAULT 'cloud',
    activo      BOOLEAN DEFAULT true,
    logo_url    TEXT,
    color_marca VARCHAR(7),
    creado_en   TIMESTAMP DEFAULT NOW(),
    trial_hasta TIMESTAMP
);

-- 2. Insertar el tenant inicial con todos los datos actuales
INSERT INTO tenants (id, nombre, slug, plan, ia_engine, activo, creado_en)
VALUES (1, 'BizLens Demo', 'bizlens-demo', 'business', 'cloud', true, NOW())
ON CONFLICT (id) DO NOTHING;

-- Resetear la secuencia del id para que arranque desde 2
SELECT setval('tenants_id_seq', GREATEST((SELECT MAX(id) FROM tenants), 1));

-- 3. Agregar tenant_id a todas las tablas existentes (nullable para no romper datos)
ALTER TABLE users              ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
ALTER TABLE cargas_historial   ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
ALTER TABLE staging_finanzas   ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
ALTER TABLE staging_operaciones ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
ALTER TABLE staging_otros      ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
ALTER TABLE fact_produccion    ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
ALTER TABLE fact_finanzas      ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
ALTER TABLE documentos_vectorizados ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
ALTER TABLE system_logs        ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
ALTER TABLE ia_config          ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
ALTER TABLE parametros_empresa ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
ALTER TABLE stored_files       ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
ALTER TABLE chat_sessions      ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
ALTER TABLE ia_config          ADD COLUMN IF NOT EXISTS ollama_url VARCHAR(255);
ALTER TABLE ia_config          ADD COLUMN IF NOT EXISTS ollama_model VARCHAR(100);

-- 4. Asignar todos los datos existentes al tenant inicial (id=1)
UPDATE users              SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE cargas_historial   SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE staging_finanzas   SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE staging_operaciones SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE staging_otros      SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE fact_produccion    SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE fact_finanzas      SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE documentos_vectorizados SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE system_logs        SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE ia_config          SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE parametros_empresa SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE stored_files       SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE chat_sessions      SET tenant_id = 1 WHERE tenant_id IS NULL;

-- 5. Crear tabla de relación usuario-tenant (un usuario puede pertenecer a múltiples empresas)
CREATE TABLE IF NOT EXISTS user_tenants (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tenant_id       INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    role_en_tenant  VARCHAR(20) DEFAULT 'operario',
    es_primario     BOOLEAN DEFAULT false,
    activo          BOOLEAN DEFAULT true,
    creado_en       TIMESTAMP DEFAULT NOW(),
    UNIQUE(user_id, tenant_id)
);

-- 6. Poblar user_tenants con los usuarios existentes (todos van al tenant 1)
INSERT INTO user_tenants (user_id, tenant_id, role_en_tenant, es_primario, activo)
SELECT id, 1, role, true, (is_active = 1)
FROM users
ON CONFLICT (user_id, tenant_id) DO NOTHING;

-- ============================================================
-- RLS (Row-Level Security) - Activar aislamiento automático
-- ============================================================

-- 7. Activar RLS en las tablas principales
ALTER TABLE stored_files       ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_sessions      ENABLE ROW LEVEL SECURITY;
ALTER TABLE cargas_historial   ENABLE ROW LEVEL SECURITY;
ALTER TABLE staging_finanzas   ENABLE ROW LEVEL SECURITY;
ALTER TABLE staging_operaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE staging_otros      ENABLE ROW LEVEL SECURITY;
ALTER TABLE fact_produccion    ENABLE ROW LEVEL SECURITY;
ALTER TABLE fact_finanzas      ENABLE ROW LEVEL SECURITY;
ALTER TABLE documentos_vectorizados ENABLE ROW LEVEL SECURITY;
ALTER TABLE system_logs        ENABLE ROW LEVEL SECURITY;
ALTER TABLE ia_config          ENABLE ROW LEVEL SECURITY;
ALTER TABLE parametros_empresa ENABLE ROW LEVEL SECURITY;

-- 8. Crear políticas RLS: usan current_setting('app.current_tenant') que el Middleware setea
-- BYPASS RLS para el superusuario de postgres (para no romper migraciones)
ALTER TABLE stored_files       FORCE ROW LEVEL SECURITY;
ALTER TABLE chat_sessions      FORCE ROW LEVEL SECURITY;
ALTER TABLE cargas_historial   FORCE ROW LEVEL SECURITY;

-- Política genérica: solo ve registros de su tenant
CREATE POLICY IF NOT EXISTS tenant_isolation_stored_files
    ON stored_files USING (
        tenant_id IS NULL OR
        tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer
    );

CREATE POLICY IF NOT EXISTS tenant_isolation_chat_sessions
    ON chat_sessions USING (
        tenant_id IS NULL OR
        tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer
    );

CREATE POLICY IF NOT EXISTS tenant_isolation_cargas
    ON cargas_historial USING (
        tenant_id IS NULL OR
        tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer
    );

CREATE POLICY IF NOT EXISTS tenant_isolation_staging_finanzas
    ON staging_finanzas USING (
        tenant_id IS NULL OR
        tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer
    );

CREATE POLICY IF NOT EXISTS tenant_isolation_staging_operaciones
    ON staging_operaciones USING (
        tenant_id IS NULL OR
        tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer
    );

CREATE POLICY IF NOT EXISTS tenant_isolation_staging_otros
    ON staging_otros USING (
        tenant_id IS NULL OR
        tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer
    );

CREATE POLICY IF NOT EXISTS tenant_isolation_fact_produccion
    ON fact_produccion USING (
        tenant_id IS NULL OR
        tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer
    );

CREATE POLICY IF NOT EXISTS tenant_isolation_fact_finanzas
    ON fact_finanzas USING (
        tenant_id IS NULL OR
        tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer
    );

CREATE POLICY IF NOT EXISTS tenant_isolation_documentos
    ON documentos_vectorizados USING (
        tenant_id IS NULL OR
        tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer
    );

CREATE POLICY IF NOT EXISTS tenant_isolation_system_logs
    ON system_logs USING (
        tenant_id IS NULL OR
        tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer
    );

CREATE POLICY IF NOT EXISTS tenant_isolation_ia_config
    ON ia_config USING (
        tenant_id IS NULL OR
        tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer
    );

CREATE POLICY IF NOT EXISTS tenant_isolation_parametros
    ON parametros_empresa USING (
        tenant_id IS NULL OR
        tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer
    );

-- ============================================================
-- Verificación final
-- ============================================================
SELECT 'Migration completed successfully!' AS status;
SELECT COUNT(*) AS total_tenants FROM tenants;
SELECT COUNT(*) AS total_user_tenants FROM user_tenants;
