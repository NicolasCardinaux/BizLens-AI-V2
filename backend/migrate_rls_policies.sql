-- Crear políticas RLS (habilitando y forzando RLS en todas las tablas multi-tenant)
DO $$
DECLARE
  policy_names TEXT[] := ARRAY[
    'tenant_isolation_stored_files',
    'tenant_isolation_chat_sessions',
    'tenant_isolation_cargas',
    'tenant_isolation_staging_finanzas',
    'tenant_isolation_staging_operaciones',
    'tenant_isolation_staging_otros',
    'tenant_isolation_fact_produccion',
    'tenant_isolation_fact_finanzas',
    'tenant_isolation_documentos',
    'tenant_isolation_system_logs',
    'tenant_isolation_ia_config',
    'tenant_isolation_parametros',
    'tenant_isolation_excel_patterns'
  ];
  table_names TEXT[] := ARRAY[
    'stored_files',
    'chat_sessions',
    'cargas_historial',
    'staging_finanzas',
    'staging_operaciones',
    'staging_otros',
    'fact_produccion',
    'fact_finanzas',
    'documentos_vectorizados',
    'system_logs',
    'ia_config',
    'parametros_empresa',
    'excel_patterns'
  ];
  i INT;
BEGIN
  FOR i IN 1..array_length(policy_names, 1) LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_names[i]);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_names[i]);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', policy_names[i], table_names[i]);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (tenant_id IS NULL OR tenant_id = NULLIF(current_setting(''app.current_tenant'', true), '''')::integer)',
      policy_names[i], table_names[i]
    );
  END LOOP;
END
$$;

ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_chat_messages ON chat_messages;
CREATE POLICY tenant_isolation_chat_messages ON chat_messages
  USING (
    EXISTS (
      SELECT 1 FROM chat_sessions cs
      WHERE cs.id = chat_messages.session_id
        AND (cs.tenant_id IS NULL OR cs.tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer)
    )
  );

SELECT 'RLS policies created OK' AS result;
