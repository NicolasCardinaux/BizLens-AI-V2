import uuid
from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship

from .database import Base

# ==========================================
# MULTI-TENANT: EMPRESAS (TENANTS)
# ==========================================

class Tenant(Base):
    __tablename__ = "tenants"

    id           = Column(Integer, primary_key=True, index=True)
    nombre       = Column(String(255), nullable=False)
    slug         = Column(String(100), unique=True, nullable=True)   # ej: "toyota-arg"
    plan         = Column(String(50), default="trial")               # trial, starter, business, enterprise
    ia_engine    = Column(String(20), default="cloud")               # cloud, local
    activo       = Column(Boolean, default=True)
    logo_url     = Column(Text, nullable=True)
    color_marca  = Column(String(7), nullable=True)                  # hex ej: "#4F46E5"
    creado_en    = Column(DateTime, default=datetime.utcnow)
    trial_hasta  = Column(DateTime, nullable=True)

    # Relación con usuarios
    user_tenants = relationship("UserTenant", back_populates="tenant", cascade="all, delete-orphan")

class UserTenant(Base):
    """
    Tabla de unión: Un usuario puede pertenecer a múltiples empresas.
    El mismo email puede ser Gerente en Empresa A y Operario en Empresa B.
    """
    __tablename__ = "user_tenants"

    id              = Column(Integer, primary_key=True, index=True)
    user_id         = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    tenant_id       = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False)
    role_en_tenant  = Column(String(20), default="operario")   # Rol específico en ESTA empresa
    es_primario     = Column(Boolean, default=False)           # Empresa principal del usuario
    activo          = Column(Boolean, default=True)
    creado_en       = Column(DateTime, default=datetime.utcnow)

    user   = relationship("User", back_populates="user_tenants")
    tenant = relationship("Tenant", back_populates="user_tenants")

# ==========================================
# GESTIÓN DE ARCHIVOS
# ==========================================

class CargasHistorial(Base):
    __tablename__ = "cargas_historial"

    id_carga             = Column(Integer, primary_key=True, index=True)
    nombre_archivo       = Column(String(255), nullable=False)
    fecha_carga          = Column(Date, default=lambda: datetime.now().date())
    estado               = Column(String(50), default="PROCESANDO")
    registros_extraidos  = Column(Integer, default=0)
    mensaje              = Column(Text, nullable=True)
    tenant_id            = Column(Integer, ForeignKey("tenants.id"), nullable=True)
    file_hash            = Column(String(64), nullable=True, index=True)  # SHA-256 para idempotencia

# ==========================================
# CAPA DE INGESTA (STAGING)
# ==========================================

class StagingFinanzas(Base):
    __tablename__ = "staging_finanzas"

    id_carga            = Column(Integer, primary_key=True, index=True)
    id_archivo          = Column(Integer, ForeignKey("cargas_historial.id_carga", ondelete="CASCADE"), nullable=True)
    fecha_operacion     = Column(Date, nullable=False)
    producto            = Column(String(100), nullable=True)
    costo_material      = Column(Numeric(18, 2), nullable=True)
    precio_venta        = Column(Numeric(18, 2), nullable=True)
    estado_validacion   = Column(String(20), default="PENDIENTE") # PENDIENTE, APROBADO, RECHAZADO
    atributos_extra     = Column(JSONB, nullable=True)
    tenant_id           = Column(Integer, ForeignKey("tenants.id"), nullable=True)

class StagingOperaciones(Base):
    __tablename__ = "staging_operaciones"

    id_carga            = Column(Integer, primary_key=True, index=True)
    id_archivo          = Column(Integer, ForeignKey("cargas_historial.id_carga", ondelete="CASCADE"), nullable=True)
    fecha_operacion     = Column(Date, nullable=False)
    turno               = Column(String(20), nullable=True)
    maquina             = Column(String(100), nullable=True)
    producto            = Column(String(100), nullable=True)
    cantidad_producida  = Column(Integer, nullable=True)
    cantidad_merma      = Column(Integer, nullable=True)
    observaciones       = Column(Text, nullable=True)
    estado_validacion   = Column(String(20), default="PENDIENTE")
    atributos_extra     = Column(JSONB, nullable=True)
    tenant_id           = Column(Integer, ForeignKey("tenants.id"), nullable=True)

class StagingOtros(Base):
    __tablename__ = "staging_otros"

    id_carga            = Column(Integer, primary_key=True, index=True)
    id_archivo          = Column(Integer, ForeignKey("cargas_historial.id_carga", ondelete="CASCADE"), nullable=True)
    fecha_operacion     = Column(Date, nullable=False)
    tipo_registro       = Column(String(50), nullable=False) # ej: "recursos_humanos", "ventas", "otro"
    entidad_principal   = Column(String(100), nullable=True) # ej: empleado, cliente, etc.
    valor_principal     = Column(Numeric(18, 2), nullable=True)
    estado_validacion   = Column(String(20), default="PENDIENTE")
    atributos_extra     = Column(JSONB, nullable=True)
    tenant_id           = Column(Integer, ForeignKey("tenants.id"), nullable=True)

# ==========================================
# STAGING UNIFICADO
# ==========================================

class StagingUnified(Base):
    __tablename__ = "staging_unified"

    id                  = Column(Integer, primary_key=True, index=True)
    nombre_archivo      = Column(String(255), nullable=False)
    ruta_archivo        = Column(String(500), nullable=False)
    tipo_detectado      = Column(String(50), nullable=True)
    preview_filas       = Column(JSONB, nullable=True)
    schema_propuesto    = Column(JSONB, nullable=True)
    estado              = Column(String(50), default="PENDIENTE_REVISION") # PENDIENTE_REVISION, APROBADO, RECHAZADO
    tenant_id           = Column(Integer, ForeignKey("tenants.id"), nullable=True)
    fecha_carga         = Column(DateTime, default=datetime.utcnow)

# ==========================================
# MODELO ESTRELLA (DIMENSIONES)
# ==========================================

class DimMaquina(Base):
    __tablename__ = "dim_maquina"

    id_maquina      = Column(Integer, primary_key=True, index=True)
    nombre_maquina  = Column(String(100), nullable=False)
    sector_planta   = Column(String(50), nullable=True)

class DimTiempo(Base):
    __tablename__ = "dim_tiempo"

    id_tiempo   = Column(Integer, primary_key=True, index=True)
    fecha       = Column(Date, nullable=False, unique=True)
    dia         = Column(Integer, nullable=True)
    mes         = Column(String(20), nullable=True)
    anio        = Column(Integer, nullable=True)

class DimProducto(Base):
    __tablename__ = "dim_producto"

    id_producto     = Column(Integer, primary_key=True, index=True)
    sku_codigo      = Column(String(50), unique=True, index=True)
    nombre_producto = Column(String(100), nullable=False)
    categoria       = Column(String(50), nullable=True)

# ==========================================
# MODELO ESTRELLA (HECHOS)
# ==========================================

class FactProduccion(Base):
    __tablename__ = "fact_produccion"

    id_produccion   = Column(Integer, primary_key=True, index=True)
    id_archivo      = Column(Integer, ForeignKey("cargas_historial.id_carga", ondelete="CASCADE"), nullable=True)
    id_maquina      = Column(Integer, ForeignKey("dim_maquina.id_maquina"))
    id_producto     = Column(Integer, ForeignKey("dim_producto.id_producto"))
    id_tiempo       = Column(Integer, ForeignKey("dim_tiempo.id_tiempo"))
    cantidad_ok     = Column(Integer, default=0)
    cantidad_merma  = Column(Integer, default=0)
    atributos_extra = Column(JSONB, nullable=True)
    tenant_id       = Column(Integer, ForeignKey("tenants.id"), nullable=True)

    maquina  = relationship("DimMaquina")
    producto = relationship("DimProducto")
    tiempo   = relationship("DimTiempo")

class FactFinanzas(Base):
    __tablename__ = "fact_finanzas"

    id_finanzas     = Column(Integer, primary_key=True, index=True)
    id_archivo      = Column(Integer, ForeignKey("cargas_historial.id_carga", ondelete="CASCADE"), nullable=True)
    id_producto     = Column(Integer, ForeignKey("dim_producto.id_producto"))
    id_tiempo       = Column(Integer, ForeignKey("dim_tiempo.id_tiempo"))
    costo_material  = Column(Numeric(18, 2), nullable=True)
    ingreso_venta   = Column(Numeric(18, 2), nullable=True)
    atributos_extra = Column(JSONB, nullable=True)
    tenant_id       = Column(Integer, ForeignKey("tenants.id"), nullable=True)

    producto = relationship("DimProducto")
    tiempo   = relationship("DimTiempo")

# ==========================================
# MODELO ESTRELLA — NUEVAS TABLAS FACT (ERP Analítico)
# ==========================================

class FactMantenimiento(Base):
    """
    Datos de paradas y mantenimiento de máquinas.
    Permite calcular: OEE completo (Disponibilidad), MTBF, MTTR.
    Para cargar: subir Excel con columnas de fecha, máquina, tipo de parada, horas.
    """
    __tablename__ = "fact_mantenimiento"

    id_mantenimiento              = Column(Integer, primary_key=True, index=True)
    id_archivo                    = Column(Integer, ForeignKey("cargas_historial.id_carga", ondelete="CASCADE"), nullable=True)
    id_tiempo                     = Column(Integer, ForeignKey("dim_tiempo.id_tiempo"), nullable=True)
    id_maquina                    = Column(Integer, ForeignKey("dim_maquina.id_maquina"), nullable=True)
    tipo_parada                   = Column(String(50), nullable=True)   # planificada, no_planificada, correctiva, preventiva
    horas_parada                  = Column(Numeric(10, 2), nullable=True)
    horas_produccion_planificada  = Column(Numeric(10, 2), nullable=True)
    causa                         = Column(String(255), nullable=True)
    atributos_extra               = Column(JSONB, nullable=True)
    tenant_id                     = Column(Integer, ForeignKey("tenants.id"), nullable=True)

    tiempo   = relationship("DimTiempo")
    maquina  = relationship("DimMaquina")


class FactEnergia(Base):
    """
    Consumo energético (electricidad, gas) por período/máquina.
    Permite calcular: kWh/unidad, costo energético/unidad, huella de carbono.
    Para cargar: subir Excel con consumo mensual de energía y/o gas por sector/máquina.
    """
    __tablename__ = "fact_energia"

    id_energia      = Column(Integer, primary_key=True, index=True)
    id_archivo      = Column(Integer, ForeignKey("cargas_historial.id_carga", ondelete="CASCADE"), nullable=True)
    id_tiempo       = Column(Integer, ForeignKey("dim_tiempo.id_tiempo"), nullable=True)
    id_maquina      = Column(Integer, ForeignKey("dim_maquina.id_maquina"), nullable=True)
    kwh_consumidos  = Column(Numeric(12, 2), nullable=True)
    costo_kwh       = Column(Numeric(10, 4), nullable=True)   # precio por kWh
    m3_gas          = Column(Numeric(12, 2), nullable=True)
    costo_gas       = Column(Numeric(10, 4), nullable=True)   # precio por m3
    sector          = Column(String(100), nullable=True)
    atributos_extra = Column(JSONB, nullable=True)
    tenant_id       = Column(Integer, ForeignKey("tenants.id"), nullable=True)

    tiempo  = relationship("DimTiempo")
    maquina = relationship("DimMaquina")


class FactRRHH(Base):
    """
    Datos de recursos humanos: horas, ausentismo, costos laborales.
    Permite calcular: productividad/operario, ausentismo, costo laboral/unidad.
    Para cargar: subir Excel de nómina o planilla de asistencia mensual.
    """
    __tablename__ = "fact_rrhh"

    id_rrhh             = Column(Integer, primary_key=True, index=True)
    id_archivo          = Column(Integer, ForeignKey("cargas_historial.id_carga", ondelete="CASCADE"), nullable=True)
    id_tiempo           = Column(Integer, ForeignKey("dim_tiempo.id_tiempo"), nullable=True)
    legajo_empleado     = Column(String(50), nullable=True)
    nombre_empleado     = Column(String(150), nullable=True)
    departamento        = Column(String(100), nullable=True)
    horas_trabajadas    = Column(Numeric(8, 2), nullable=True)
    horas_extra         = Column(Numeric(8, 2), nullable=True)
    ausencias_dias      = Column(Numeric(6, 2), nullable=True)
    costo_laboral       = Column(Numeric(12, 2), nullable=True)
    atributos_extra     = Column(JSONB, nullable=True)
    tenant_id           = Column(Integer, ForeignKey("tenants.id"), nullable=True)

    tiempo = relationship("DimTiempo")


class FactInventario(Base):
    """
    Niveles de stock por producto y período.
    Permite calcular: rotación, días de inventario, stock inmovilizado, riesgo de quiebre.
    Para cargar: subir Excel de inventario con stock inicial, final y costos por producto.
    """
    __tablename__ = "fact_inventario"

    id_inventario   = Column(Integer, primary_key=True, index=True)
    id_archivo      = Column(Integer, ForeignKey("cargas_historial.id_carga", ondelete="CASCADE"), nullable=True)
    id_tiempo       = Column(Integer, ForeignKey("dim_tiempo.id_tiempo"), nullable=True)
    id_producto     = Column(Integer, ForeignKey("dim_producto.id_producto"), nullable=True)
    stock_inicial   = Column(Numeric(14, 2), nullable=True)
    stock_final     = Column(Numeric(14, 2), nullable=True)
    costo_unitario  = Column(Numeric(12, 4), nullable=True)
    atributos_extra = Column(JSONB, nullable=True)
    tenant_id       = Column(Integer, ForeignKey("tenants.id"), nullable=True)

    tiempo   = relationship("DimTiempo")
    producto = relationship("DimProducto")


class KPISnapshot(Base):
    """
    Cache de KPIs calculados por el KPIEngine.
    Evita recalcular en cada request y permite comparación histórica.
    Se invalida automáticamente cuando se aprueban nuevos datos.
    """
    __tablename__ = "kpi_snapshots"

    id             = Column(Integer, primary_key=True, index=True)
    tenant_id      = Column(Integer, ForeignKey("tenants.id"), nullable=True)
    periodo_mes    = Column(Integer, nullable=False)
    periodo_anio   = Column(Integer, nullable=False)
    kpi_name       = Column(String(100), nullable=False)   # 'oee', 'margen_bruto', etc.
    kpi_value      = Column(Numeric(18, 4), nullable=True)
    kpi_metadata   = Column(JSONB, nullable=True)          # Descomposición del KPI
    disponible     = Column(Boolean, default=True)          # False si no hay datos suficientes
    calculado_en   = Column(DateTime, default=datetime.utcnow)



# ==========================================
# VECTOR STORE (RAG)
# ==========================================

class DocumentoVectorizado(Base):
    __tablename__ = "documentos_vectorizados"

    id_documento      = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    origen_archivo    = Column(String(255), nullable=True)
    contenido_texto   = Column(Text, nullable=False)
    metadatos         = Column(JSONB, nullable=True)
    vector_embedding  = Column(Vector(768))
    tenant_id         = Column(Integer, ForeignKey("tenants.id"), nullable=True)

# ==========================================
# CONFIGURACION DEL SISTEMA
# ==========================================

class ParametrosEmpresa(Base):
    __tablename__ = "parametros_empresa"

    id                       = Column(Integer, primary_key=True, index=True)
    limite_merma_tolerable   = Column(Numeric(18, 2), default=5.0)
    objetivo_margen_neto     = Column(Numeric(18, 2), default=15.0)
    objetivo_oee             = Column(Numeric(18, 2), default=85.0)
    parametros_custom        = Column(JSONB, default={})
    parametros_categorias    = Column(JSONB, default=lambda: {
        "produccion": {
            "oee_objetivo": {"valor": 85.0, "unidad": "%", "descripcion": "Overall Equipment Effectiveness"},
            "limite_merma": {"valor": 5.0, "unidad": "%", "descripcion": "Porcentaje maximo de desperdicios admitido"},
            "disponibilidad_minima": {"valor": 90.0, "unidad": "%", "descripcion": "Disponibilidad minima de equipos"},
            "tiempo_setup_max": {"valor": 30, "unidad": "min", "descripcion": "Tiempo maximo de configuracion de maquina"},
        },
        "financiero": {
            "margen_rentabilidad": {"valor": 20.0, "unidad": "%", "descripcion": "Beneficio bruto minimo aceptable"},
            "costo_max_unidad": {"valor": 0, "unidad": "$", "descripcion": "Costo maximo por unidad producida"},
            "roi_minimo": {"valor": 10.0, "unidad": "%", "descripcion": "Retorno minimo sobre la inversion"},
        },
        "rrhh": {
            "horas_extra_max": {"valor": 50, "unidad": "hs/mes", "descripcion": "Limite de horas extra mensuales"},
            "ausentismo_max": {"valor": 5.0, "unidad": "%", "descripcion": "Tasa maxima de ausentismo tolerable"},
        },
        "logistica": {
            "stock_seguridad": {"valor": 7, "unidad": "dias", "descripcion": "Stock minimo de seguridad"},
            "lead_time_max": {"valor": 15, "unidad": "dias", "descripcion": "Lead time maximo aceptable"},
        },
        "custom": {}
    })
    fecha_actualizacion = Column(Date, default=lambda: datetime.now().date())
    tenant_id           = Column(Integer, ForeignKey("tenants.id"), nullable=True)

# ==========================================
# USUARIOS Y AUTENTICACIÓN
# ==========================================

class User(Base):
    __tablename__ = "users"

    id              = Column(Integer, primary_key=True, index=True)
    nombre          = Column(String(100), nullable=False)
    email           = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role            = Column(String(20), default="operario")  # gerente, operario, analista_it, superadmin
    empresa         = Column(String(100), nullable=True)
    telefono        = Column(String(50), nullable=True)
    departamento    = Column(String(100), nullable=True)
    ubicacion       = Column(String(100), nullable=True)
    is_active       = Column(Integer, default=1)  # 1=active, 0=inactive
    tenant_id       = Column(Integer, ForeignKey("tenants.id"), nullable=True)  # tenant principal
    created_at      = Column(Date, default=lambda: datetime.now().date())
    # —— 2FA ——
    is_2fa_enabled        = Column(Boolean, default=False)       # Autenticación de dos factores activa
    totp_secret           = Column(String(64), nullable=True)    # Secreto TOTP (encriptado en producción)
    # —— Seguridad y auditoría enterprise (Fase 4.3) ——
    last_login_at         = Column(DateTime, nullable=True)      # Último acceso exitoso
    failed_login_count    = Column(Integer, default=0)           # Intentos fallidos consecutivos
    password_reset_token  = Column(String(128), nullable=True)   # Token de reset one-time
    password_reset_expires= Column(DateTime, nullable=True)      # Expiración del token de reset

    # Relación con múltiples tenants
    user_tenants   = relationship("UserTenant", back_populates="user", cascade="all, delete-orphan")
    oauth_accounts = relationship("OAuthAccount", back_populates="user", cascade="all, delete-orphan")

# ==========================================
# LOGS DEL SISTEMA
# ==========================================

class SystemLog(Base):
    __tablename__ = "system_logs"

    id          = Column(Integer, primary_key=True, index=True)
    user_id     = Column(Integer, ForeignKey("users.id"), nullable=True)
    user_email  = Column(String(255), nullable=True)
    action      = Column(String(100), nullable=False)
    endpoint    = Column(String(255), nullable=True)
    method      = Column(String(10), nullable=True)
    status_code = Column(Integer, nullable=True)
    ip_address  = Column(String(50), nullable=True)
    details     = Column(Text, nullable=True)
    timestamp   = Column(DateTime, default=datetime.utcnow)  # FIX: DateTime (antes era Date sin hora)
    tenant_id   = Column(Integer, ForeignKey("tenants.id"), nullable=True)

    user = relationship("User")

# ==========================================
# CONFIGURACIÓN DE IA (por empresa)
# ==========================================

class IAConfig(Base):
    __tablename__ = "ia_config"

    id                    = Column(Integer, primary_key=True, index=True)
    modelo_activo         = Column(String(50), default="gemini-3.5-flash")
    api_key_encrypted     = Column(Text, nullable=True)
    temperatura           = Column(Numeric(3, 2), default=0.1)
    chunk_size            = Column(Integer, default=1000)
    chunk_overlap         = Column(Integer, default=200)
    embedding_dimensions  = Column(Integer, default=768)
    system_prompt         = Column(Text, nullable=True)
    custom_instructions   = Column(Text, nullable=True)
    use_local_model       = Column(Integer, default=0)
    ollama_url            = Column(String(255), nullable=True)   # URL del servidor Ollama local
    ollama_model          = Column(String(100), nullable=True)   # ej: "llama3", "mistral"
    updated_at            = Column(Date, default=lambda: datetime.now().date())
    tenant_id             = Column(Integer, ForeignKey("tenants.id"), nullable=True)


# ==========================================
# PROMPT OVERRIDES (editor de prompts)
# ==========================================

class AIPromptOverride(Base):
    """Overrides editables de prompts del sistema por tenant."""
    __tablename__ = "ai_prompt_overrides"

    id            = Column(Integer, primary_key=True, index=True)
    prompt_name   = Column(String(100), nullable=False)   # ej: 'chat_system_prompt'
    prompt_text   = Column(Text, nullable=False)
    module        = Column(String(50), nullable=True)     # ETL, Chat, KPI, Intelligence
    updated_by    = Column(Integer, ForeignKey("users.id"), nullable=True)
    updated_at    = Column(DateTime, default=datetime.utcnow)
    tenant_id     = Column(Integer, ForeignKey("tenants.id"), nullable=True)

    __table_args__ = (
        # Un solo override activo por nombre+tenant
        {'extend_existing': True},
    )

# ==========================================
# ARCHIVOS GUARDADOS (REPOSITORIO)
# ==========================================

class StoredFile(Base):
    __tablename__ = "stored_files"

    id              = Column(Integer, primary_key=True, index=True)
    nombre_archivo  = Column(String(255), nullable=False)
    ruta_archivo    = Column(String(500), nullable=False)
    tipo_archivo    = Column(String(50), nullable=True)
    tamano_bytes    = Column(Integer, nullable=True)
    uploaded_by     = Column(Integer, ForeignKey("users.id"), nullable=True)
    descripcion     = Column(Text, nullable=True)
    prioridad       = Column(String(50), default="Normal")
    estado          = Column(String(20), default="GUARDADO")  # GUARDADO, PROCESANDO, PROCESADO
    created_at      = Column(Date, default=lambda: datetime.now().date())
    tenant_id       = Column(Integer, ForeignKey("tenants.id"), nullable=True)

    user = relationship("User")

# ==========================================
# HISTORIAL DE CHAT IA
# ==========================================

class ChatSession(Base):
    __tablename__ = "chat_sessions"

    id         = Column(Integer, primary_key=True, index=True)
    user_id    = Column(Integer, ForeignKey("users.id"), nullable=True)
    title      = Column(String(255), nullable=True, default="Nueva Conversación")
    is_pinned  = Column(Boolean, default=False)
    created_at = Column(Date, default=lambda: datetime.now().date())
    updated_at = Column(Date, default=lambda: datetime.now().date())
    tenant_id  = Column(Integer, ForeignKey("tenants.id"), nullable=True)

    user     = relationship("User")
    messages = relationship("ChatMessage", back_populates="session", cascade="all, delete-orphan")

class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id         = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("chat_sessions.id"))
    role       = Column(String(50), nullable=False) # 'user' o 'assistant'
    content    = Column(Text, nullable=False)
    sources    = Column(JSONB, nullable=True) # Fuentes RAG utilizadas
    created_at = Column(Date, default=lambda: datetime.now().date())

    session = relationship("ChatSession", back_populates="messages")

# ==========================================
# USO DE IA (CUOTAS POR TENANT)
# ==========================================

class AIUsage(Base):
    __tablename__ = "ai_usage"

    id         = Column(Integer, primary_key=True, index=True)
    tenant_id  = Column(Integer, ForeignKey("tenants.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


# ==========================================
# SEGURIDAD: API KEYS (Fase 5)
# ==========================================

class APIKey(Base):
    """
    Claves API por tenant para integraciones externas (ERP, CRM, etc.).
    Permite autenticación sin usuario, a nivel de empresa.
    """
    __tablename__ = "api_keys"

    id          = Column(Integer, primary_key=True, index=True)
    tenant_id   = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False)
    created_by  = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    nombre      = Column(String(100), nullable=False)          # ej: "Integración SAP"
    key_prefix  = Column(String(10), nullable=False)           # ej: "blz_" + primeros 6 chars
    key_hash    = Column(String(255), nullable=False, unique=True)  # SHA-256 del token completo
    permisos    = Column(JSONB, default=lambda: ["read"])      # ["read"] | ["read","write"]
    activa      = Column(Boolean, default=True)
    ultimo_uso  = Column(DateTime, nullable=True)
    expira_en   = Column(DateTime, nullable=True)              # None = nunca expira
    created_at  = Column(DateTime, default=datetime.utcnow)


# ==========================================
# SEGURIDAD: SESIONES DE USUARIO (Fase 5)
# ==========================================

class UserSession(Base):
    """
    Registro de sesiones activas por usuario.
    Permite ver desde qué dispositivos/IPs está logueado y revocarlos.
    """
    __tablename__ = "user_sessions"

    id            = Column(Integer, primary_key=True, index=True)
    user_id       = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    tenant_id     = Column(Integer, ForeignKey("tenants.id"), nullable=True)
    session_token = Column(String(255), nullable=False, unique=True)  # hash del JWT
    ip_address    = Column(String(45), nullable=True)
    user_agent    = Column(String(300), nullable=True)
    activa        = Column(Boolean, default=True)
    created_at    = Column(DateTime, default=datetime.utcnow)
    last_seen_at  = Column(DateTime, default=datetime.utcnow)
    expires_at    = Column(DateTime, nullable=True)


# ==========================================
# TRAZABILIDAD: HISTORIAL DE EDICIONES
# ==========================================

class DataEditLog(Base):
    """
    Registra cada modificación realizada sobre registros de datos importados.
    Permite auditoría completa: quién cambió qué, cuándo y por qué.
    """
    __tablename__ = "data_edit_logs"

    id              = Column(Integer, primary_key=True, index=True)
    tabla           = Column(String(50), nullable=False)        # ej: staging_operaciones
    registro_id     = Column(Integer, nullable=False)           # PK del registro modificado
    campo           = Column(String(100), nullable=False)       # nombre del campo modificado
    valor_anterior  = Column(Text, nullable=True)               # valor previo (como string)
    valor_nuevo     = Column(Text, nullable=True)               # valor nuevo (como string)
    editado_por     = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    editado_en      = Column(DateTime, default=datetime.utcnow)
    motivo          = Column(Text, nullable=True)               # justificación del cambio
    tenant_id       = Column(Integer, ForeignKey("tenants.id"), nullable=True)

    editor = relationship("User")


# ==========================================
# ETL DINÁMICO: DATOS FLEXIBLES (Fase Extra)
# ==========================================

class FactDinamica(Base):
    """
    Tabla genérica para datos de cualquier área (RRHH, Logística, Ventas, etc.).
    Usa JSONB para flexibilidad total — el esquema lo define la IA.
    """
    __tablename__ = "fact_dinamica"

    id             = Column(Integer, primary_key=True, index=True)
    tenant_id      = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False)
    origen_datos   = Column(String(100), nullable=False)  # 'RRHH', 'Logística', 'Ventas', etc.
    fecha_registro = Column(DateTime, default=datetime.utcnow)
    datos          = Column(JSONB, nullable=False)         # Fila de datos libre
    estado_validacion = Column(String(20), default="PENDIENTE")
    id_carga       = Column(Integer, nullable=True)


class MetadatosGraficos(Base):
    """
    Configuración de UI generada por el LLM para cada tipo de datos.
    El frontend lee config_ui para saber cómo renderizar dinámicamente.
    """
    __tablename__ = "metadatos_graficos"

    id            = Column(Integer, primary_key=True, index=True)
    tenant_id     = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False)
    origen_datos  = Column(String(100), nullable=False)
    nombre_display = Column(String(200), nullable=True)  # Nombre editable por el usuario
    config_ui     = Column(JSONB, nullable=False)   # { charts: [...], kpis: [...], color: '...' }
    created_at    = Column(DateTime, default=datetime.utcnow)
    updated_at    = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


# ==========================================
# ETL DINÁMICO: MÉTRICAS ESTRUCTURADAS (Series de Tiempo)
# ==========================================

class FactMetricasDinamicas(Base):
    """
    Series de tiempo normalizadas por módulo/categoría.
    Complementa a FactDinamica (JSONB libre) con datos estructurados
    para alimentar Sparklines, tendencias y gráficos temporales.
    Se puebla automáticamente desde el hook _extract_dynamic_metrics
    al finalizar cada proceso ETL exitoso.
    """
    __tablename__ = "fact_metricas_dinamicas"

    id                = Column(Integer, primary_key=True, index=True)
    tenant_id         = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    fecha             = Column(Date, nullable=False, index=True)
    categoria         = Column(String(50), nullable=False, index=True)
    nombre_metrica    = Column(String(100), nullable=False)
    valor_numerico    = Column(Numeric(18, 4), nullable=True)
    unidad            = Column(String(20), nullable=True)
    origen_archivo_id = Column(Integer, ForeignKey("cargas_historial.id_carga", ondelete="SET NULL"), nullable=True)
    created_at        = Column(DateTime, default=datetime.utcnow)


# ==========================================
# SEGURIDAD: INTENTOS DE LOGIN (Anti fuerza bruta)
# ==========================================


class LoginAttempt(Base):
    """
    Registra cada intento de login (exitoso o fallido) por IP y email.
    Permite detectar ataques de fuerza bruta y bloquear IPs sospechosas.
    """
    __tablename__ = "login_attempts"

    id         = Column(Integer, primary_key=True, index=True)
    ip_address = Column(String(50), nullable=False, index=True)
    email      = Column(String(255), nullable=True)
    success    = Column(Boolean, default=False)
    blocked    = Column(Boolean, default=False)
    timestamp  = Column(DateTime, default=datetime.utcnow, index=True)


# ==========================================
# SEGURIDAD: TOKENS DE INVITACIÓN (Persistentes)
# ==========================================

class InvitationToken(Base):
    """
    Tokens de invitación para unirse a un tenant.
    Reemplaza el dict en memoria (_invite_tokens) que se perdía al reiniciar.
    """
    __tablename__ = "invitation_tokens"

    id         = Column(Integer, primary_key=True, index=True)
    token      = Column(String(128), unique=True, nullable=False, index=True)
    tenant_id  = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False)
    invited_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    email      = Column(String(255), nullable=True)   # Si la invitación es para un email específico
    role       = Column(String(20), default="operario")
    used       = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    expires_at = Column(DateTime, nullable=False)     # TTL de 48 horas

    tenant = relationship("Tenant")


# ==========================================
# ETL: AUDIT LOG COMPLETO (v2)
# ==========================================

class ETLAuditLog(Base):
    """
    Registro detallado de cada fase del pipeline ETL por hoja procesada.
    Permite debugging completo y trazabilidad total del procesamiento.
    """
    __tablename__ = "etl_audit_logs"

    id                    = Column(Integer, primary_key=True, index=True)
    tenant_id             = Column(Integer, ForeignKey("tenants.id"), nullable=True)
    id_carga              = Column(Integer, ForeignKey("cargas_historial.id_carga", ondelete="CASCADE"), nullable=True)
    sheet_name            = Column(String(255), nullable=True)
    bloque_idx            = Column(Integer, default=0)              # Para hojas con múltiples bloques
    fase                  = Column(String(50), nullable=True)       # PROFILING/STRUCTURE/EXTRACT/NORMALIZE/VALIDATE/SUPERVISOR/LOAD
    status                = Column(String(20), default="OK")        # OK/WARNING/ERROR/AMBIGUOUS
    registros_extraidos   = Column(Integer, default=0)
    registros_descartados = Column(Integer, default=0)
    registros_ambiguos    = Column(Integer, default=0)
    warnings              = Column(JSONB, nullable=True)            # Lista de advertencias [{campo, mensaje, valor}]
    errores               = Column(JSONB, nullable=True)
    sheet_profile         = Column(JSONB, nullable=True)            # SheetProfile serializado para debugging
    duracion_segundos     = Column(Numeric(10, 3), nullable=True)
    created_at            = Column(DateTime, default=datetime.utcnow)


# ==========================================
# NOTIFICACIONES DEL SISTEMA
# ==========================================

class Notification(Base):
    """
    Notificaciones del sistema para el usuario.
    Alimentadas por el ETL, alertas de KPIs y validaciones pendientes.
    """
    __tablename__ = "notifications"

    id         = Column(Integer, primary_key=True, index=True)
    tenant_id  = Column(Integer, ForeignKey("tenants.id"), nullable=True)
    user_id    = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    tipo       = Column(String(50), nullable=False)   # etl_inicio/etl_completado/etl_error/etl_warning/etl_timeout/validacion_pendiente/alerta_kpi
    titulo     = Column(String(255), nullable=False)
    mensaje    = Column(Text, nullable=True)
    meta_data  = Column("metadata", JSONB, nullable=True)         # {id_carga, archivo, registros_ok, registros_ambiguos, etc.}
    leida      = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User")


# ==========================================
# ETL KNOWLEDGE BASE (Active Learning — v2.1)
# ==========================================

class ETLKnowledgeBase(Base):
    """
    Almacena patrones de correcciones manuales del ETL para aprendizaje activo.
    Cuando un usuario corrige un dato mal parseado, guardamos el patrón para
    que el ETL lo reconozca y corrija automáticamente en el futuro.
    """
    __tablename__ = "etl_knowledge_base"

    id                 = Column(Integer, primary_key=True, index=True)
    tenant_id          = Column(Integer, ForeignKey("tenants.id"), nullable=True)
    excel_sample_hash  = Column(String(64), nullable=True, index=True)  # SHA-256 del fragmento problemático
    error_type         = Column(String(50), nullable=True)              # wrong_header_level/missed_total/wrong_date/wrong_mapping
    correction_context = Column(JSONB, nullable=True)                   # {campo, valor_original, valor_correcto, columna_detectada}
    embedding          = Column(Vector(768), nullable=True)             # pgvector — para RAG en v2.1
    used_count         = Column(Integer, default=0)
    created_at         = Column(DateTime, default=datetime.utcnow)


# ==========================================
# BUSINESS RULES — KPI Engine (Fase 4.2)
# ==========================================

class KPIDefinition(Base):
    """KPI configurado por el tenant con umbrales de alerta."""
    __tablename__ = "kpi_definitions"

    id             = Column(Integer, primary_key=True, index=True)
    tenant_id      = Column(Integer, ForeignKey("tenants.id"), nullable=False)
    nombre         = Column(String(100), nullable=False)
    area           = Column(String(100), nullable=True)    # ej: Producción, Finanzas, RRHH
    columna_fuente = Column(String(100), nullable=True)    # columna del dataset a evaluar
    agregacion     = Column(String(20), default="sum")     # sum, avg, count, max, min
    unidad         = Column(String(50), nullable=True)     # ej: kg, $, horas, %
    icono          = Column(String(10), nullable=True)     # emoji
    descripcion    = Column(Text, nullable=True)
    activo         = Column(Boolean, default=True)
    created_at     = Column(DateTime, default=datetime.utcnow)

    thresholds = relationship("KPIThreshold", back_populates="kpi", cascade="all, delete-orphan")


class KPIThreshold(Base):
    """Umbral de alerta para un KPI (verde / amarillo / rojo)."""
    __tablename__ = "kpi_thresholds"

    id             = Column(Integer, primary_key=True, index=True)
    kpi_id         = Column(Integer, ForeignKey("kpi_definitions.id", ondelete="CASCADE"), nullable=False)
    nivel          = Column(String(20), nullable=False)    # verde, amarillo, rojo
    operador       = Column(String(20), nullable=False)    # gt, lt, gte, lte, eq, between
    valor_min      = Column(Numeric(18, 4), nullable=True)
    valor_max      = Column(Numeric(18, 4), nullable=True)
    mensaje_alerta = Column(Text, nullable=True)
    created_at     = Column(DateTime, default=datetime.utcnow)

    kpi = relationship("KPIDefinition", back_populates="thresholds")


# ==========================================
# AI INTERACTION LOG (Fase 4.1)
# ==========================================

class AIInteractionLog(Base):
    """Log de cada llamada al LLM con tokens y latencia para el AI Control Center."""
    __tablename__ = "ai_interaction_logs"

    id          = Column(Integer, primary_key=True, index=True)
    tenant_id   = Column(Integer, ForeignKey("tenants.id"), nullable=True)
    user_id     = Column(Integer, ForeignKey("users.id"), nullable=True)
    router      = Column(String(100), nullable=True)    # ej: etl, chat, kpi, test
    prompt_hash = Column(String(64), nullable=True)     # SHA256 del prompt (privacidad)
    tokens_in   = Column(Integer, default=0)
    tokens_out  = Column(Integer, default=0)
    latency_ms  = Column(Integer, default=0)
    model_used  = Column(String(100), nullable=True)
    success     = Column(Boolean, default=True)
    created_at  = Column(DateTime, default=datetime.utcnow)


# ==========================================
# WEBHOOKS (Fase 7.2)
# ==========================================

class Webhook(Base):
    """Webhooks salientes: notifica sistemas externos ante eventos de BizLens."""
    __tablename__ = "webhooks"

    id            = Column(Integer, primary_key=True, index=True)
    tenant_id     = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False)
    name          = Column(String(200), nullable=False)
    url           = Column(Text, nullable=False)
    secret        = Column(String(200), nullable=True)   # HMAC-SHA256 signing secret
    events        = Column(JSONB, default=list)           # ["etl.completed", "kpi.alert", ...]
    is_active     = Column(Boolean, default=True)
    failure_count = Column(Integer, default=0)
    created_at    = Column(DateTime, default=datetime.utcnow)
    updated_at    = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    deliveries = relationship("WebhookDelivery", back_populates="webhook", cascade="all, delete-orphan")


class WebhookDelivery(Base):
    """Registro de cada intento de entrega de un webhook."""
    __tablename__ = "webhook_deliveries"

    id              = Column(Integer, primary_key=True, index=True)
    webhook_id      = Column(Integer, ForeignKey("webhooks.id", ondelete="CASCADE"), nullable=False)
    event           = Column(String(100), nullable=False)
    payload         = Column(JSONB, nullable=True)
    response_status = Column(Integer, nullable=True)
    response_body   = Column(Text, nullable=True)
    duration_ms     = Column(Integer, nullable=True)
    success         = Column(Boolean, default=False)
    error_message   = Column(Text, nullable=True)
    created_at      = Column(DateTime, default=datetime.utcnow)

    webhook = relationship("Webhook", back_populates="deliveries")


# ==========================================
# SSO / OAUTH ACCOUNTS (Fase 7.1)
# ==========================================

class OAuthAccount(Base):
    """Vincula un usuario local con una cuenta SSO externa (Google, Microsoft)."""
    __tablename__ = "oauth_accounts"

    id               = Column(Integer, primary_key=True, index=True)
    user_id          = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    provider         = Column(String(30), nullable=False)         # "google" | "microsoft"
    provider_user_id = Column(String(200), nullable=False)        # sub / oid del proveedor
    provider_email   = Column(String(200), nullable=True)
    is_active        = Column(Boolean, default=True)
    created_at       = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="oauth_accounts")


# ==========================================
# EXCEL PATTERN MEMORY (Motor de Memoria de Patrones)
# ==========================================

class ExcelPattern(Base):
    """
    Almacena la firma estructural (fingerprint) y la configuración de parsing
    aprendida por la IA para un formato de Excel de un tenant específico.

    Ciclo de vida:
      1. Primera carga de un Excel nuevo (cache miss): la IA analiza la estructura,
         extrae y valida los datos. Al finalizar con éxito, se crea un registro aquí.
      2. Cargas posteriores del mismo formato (cache hit): el pipeline detecta la
         coincidencia por fingerprint_hash, carga la estructura guardada y omite
         por completo la llamada a la IA — procesamiento instantáneo y determinista.
    """
    __tablename__ = "excel_patterns"

    id                  = Column(Integer, primary_key=True, index=True)
    tenant_id           = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    name                = Column(String(200), nullable=False)            # Nombre descriptivo editable
    sheet_name          = Column(String(200), nullable=False)            # Nombre de la hoja de cálculo
    module_type         = Column(String(50), nullable=True)              # operaciones, finanzas, rrhh, etc.
    fingerprint_hash    = Column(String(64), nullable=False, index=True) # SHA-256 de la firma de columnas
    column_fingerprint  = Column(JSONB, nullable=True)                   # Lista de nombres de columnas normalizados
    structure_data      = Column(JSONB, nullable=False)                  # SheetStructure serializada completa
    usage_count         = Column(Integer, default=1)                     # Número de veces que se reutilizó
    last_used_at        = Column(DateTime, default=datetime.utcnow)
    is_verified         = Column(Boolean, default=False)                 # True = confirmado por usuario
    created_at          = Column(DateTime, default=datetime.utcnow)
    created_by          = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    tenant  = relationship("Tenant")
    creator = relationship("User", foreign_keys=[created_by])
