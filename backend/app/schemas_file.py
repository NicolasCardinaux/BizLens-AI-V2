from datetime import date
from typing import Any, Dict, List, Optional

from pydantic import BaseModel


class CargasHistorialResponse(BaseModel):
    id_carga: int
    nombre_archivo: str
    fecha_carga: date
    estado: str
    registros_extraidos: int
    mensaje: Optional[str] = None

    class Config:
        from_attributes = True

class StagingOperacionesBase(BaseModel):
    fecha_operacion: date
    turno: Optional[str] = None
    maquina: Optional[str] = None
    producto: Optional[str] = None
    cantidad_producida: Optional[int] = None
    cantidad_merma: Optional[int] = None
    observaciones: Optional[str] = None
    atributos_extra: Optional[Dict[str, Any]] = None

class StagingOperacionesResponse(StagingOperacionesBase):
    id_carga: int
    estado_validacion: str

    class Config:
        from_attributes = True

class StagingFinanzasBase(BaseModel):
    fecha_operacion: date
    producto: Optional[str] = None
    costo_material: Optional[float] = None
    precio_venta: Optional[float] = None
    atributos_extra: Optional[Dict[str, Any]] = None

class StagingFinanzasResponse(StagingFinanzasBase):
    id_carga: int
    estado_validacion: str

    class Config:
        from_attributes = True

class UploadResponse(BaseModel):
    message: str
    tipo_archivo: str
    sheets: List[str]
    columns: Optional[List[str]] = []
    temp_filename: str
    duplicate: bool = False
    duplicate_info: Optional[Dict[str, Any]] = None  # {id_carga_original, fecha_original, nombre_archivo, registros}
    file_hash: Optional[str] = None                  # SHA-256 del archivo

class PreprocessRequest(BaseModel):
    temp_filename: str
    sheets: List[str]

class ProcessSheetsRequest(BaseModel):
    temp_filename: str
    sheets: List[str]
    sheet_column_mapping: Optional[Dict[str, Dict[str, str]]] = None
    global_context: Optional[str] = None
    draft_id: Optional[int] = None
    file_hash: Optional[str] = None  # SHA-256 para idempotencia
    modulo: Optional[str] = None     # Categoría seleccionada por el usuario

# ==========================================
# AUTHENTICATION & USERS
# ==========================================

class UserCreate(BaseModel):
    nombre: str
    email: str
    password: str
    role: str = "operario"
    empresa: Optional[str] = None

class UserUpdate(BaseModel):
    nombre: Optional[str] = None
    email: Optional[str] = None
    password: Optional[str] = None
    role: Optional[str] = None
    empresa: Optional[str] = None
    telefono: Optional[str] = None
    departamento: Optional[str] = None
    ubicacion: Optional[str] = None
    is_active: Optional[int] = None

class UserResponse(BaseModel):
    id: int
    nombre: str
    email: str
    role: str
    empresa: Optional[str] = None
    telefono: Optional[str] = None
    departamento: Optional[str] = None
    ubicacion: Optional[str] = None
    is_active: int
    created_at: date

    class Config:
        from_attributes = True


class ChangePasswordRequest(BaseModel):
    old_password: str
    new_password: str

# Token se define abajo con los campos completos (tenants + active_tenant_id)

class LoginRequest(BaseModel):
    email: str
    password: str

class RefreshRequest(BaseModel):
    refresh_token: str

class SwitchTenantRequest(BaseModel):
    tenant_id: int

class TenantInfo(BaseModel):
    id: int
    nombre: str
    slug: Optional[str] = None
    plan: str
    ia_engine: str
    logo_url: Optional[str] = None
    color_marca: Optional[str] = None
    role_en_tenant: str
    es_primario: bool

class Token(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserResponse
    tenants: Optional[List[Any]] = []
    active_tenant_id: Optional[int] = None


class SystemLogResponse(BaseModel):
    id: int
    user_id: Optional[int] = None
    user_email: Optional[str] = None
    action: str
    endpoint: Optional[str] = None
    method: Optional[str] = None
    status_code: Optional[int] = None
    ip_address: Optional[str] = None
    details: Optional[str] = None
    timestamp: Optional[date] = None

    class Config:
        from_attributes = True

# ==========================================
# IA CONFIG
# ==========================================

class IAConfigResponse(BaseModel):
    id: int
    modelo_activo: str
    temperatura: float
    chunk_size: int
    chunk_overlap: int
    embedding_dimensions: int
    system_prompt: Optional[str] = None
    custom_instructions: Optional[str] = None
    use_local_model: int
    has_api_key: bool = False

    class Config:
        from_attributes = True

class IAConfigUpdate(BaseModel):
    modelo_activo: Optional[str] = None
    api_key: Optional[str] = None
    temperatura: Optional[float] = None
    chunk_size: Optional[int] = None
    chunk_overlap: Optional[int] = None
    system_prompt: Optional[str] = None
    custom_instructions: Optional[str] = None
    use_local_model: Optional[int] = None

# ==========================================
# ARCHIVOS GUARDADOS
# ==========================================

class StoredFileResponse(BaseModel):
    id: int
    nombre_archivo: str
    tipo_archivo: Optional[str] = None
    tamano_bytes: Optional[int] = None
    descripcion: Optional[str] = None
    prioridad: Optional[str] = None
    estado: str
    created_at: date
    uploaded_by: Optional[int] = None
    uploaded_by_name: Optional[str] = None
    uploaded_by_role: Optional[str] = None

    class Config:
        from_attributes = True
