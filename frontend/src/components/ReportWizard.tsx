import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  XIcon, ChevronRightIcon, ChevronLeftIcon, CheckCircle2Icon,
  FileTextIcon, FactoryIcon, DollarSignIcon, TrendingUpIcon,
  ShieldCheckIcon, BarChart3Icon, PackageIcon, HeartPulseIcon,
  ActivityIcon, PieChartIcon, CalendarIcon, TargetIcon,
  ClipboardListIcon, LayersIcon, GlobeIcon, SettingsIcon,
  FileSpreadsheetIcon, PresentationIcon, Loader2Icon, ZapIcon
} from 'lucide-react';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ReportConfig {
  tipo: string;
  label: string;
  periodoTipo: 'mensual' | 'trimestral' | 'semestral' | 'anual';
  mes: number;
  anio: number;
  trimestre?: number;
  semestre?: number;
  formato: 'pdf' | 'pptx' | 'ambos';
  nivelDetalle: 'ejecutivo' | 'detallado' | 'completo';
  idioma: 'es' | 'en';
  incluirGraficos: boolean;
  incluirRecomendaciones: boolean;
  incluirAlerts: boolean;
}

interface ReportTypeOption {
  id: string;
  label: string;
  desc: string;
  icon: React.ReactNode;
  audiencia: string;
  categoria: 'ejecutivo' | 'financiero' | 'operativo' | 'estrategico' | 'rrhh' | 'inventario';
  color: string;
}

interface ReportWizardProps {
  open: boolean;
  onClose: () => void;
  onGenerate: (config: ReportConfig) => void;
  loading?: boolean;
  availableKpis?: Record<string, any>;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const REPORT_TYPES: ReportTypeOption[] = [
  // Ejecutivos
  { id: 'ejecutivo_mensual', label: 'Resumen Ejecutivo', desc: 'Vista completa del período para directivos', icon: <FileTextIcon className="w-5 h-5" />, audiencia: 'Directores · Inversores', categoria: 'ejecutivo', color: 'from-violet-600 to-indigo-600' },
  { id: 'ejecutivo_trimestral', label: 'Informe Trimestral', desc: 'Análisis de 3 meses con tendencias', icon: <LayersIcon className="w-5 h-5" />, audiencia: 'Directorio · Inversores', categoria: 'ejecutivo', color: 'from-violet-600 to-indigo-600' },
  { id: 'ejecutivo_anual', label: 'Informe Anual', desc: 'Balance integral del año fiscal', icon: <ClipboardListIcon className="w-5 h-5" />, audiencia: 'Directorio · Accionistas', categoria: 'ejecutivo', color: 'from-violet-600 to-indigo-600' },
  // Financieros
  { id: 'financiero', label: 'Balance Financiero', desc: 'Ingresos, costos, márgenes y flujo de caja', icon: <DollarSignIcon className="w-5 h-5" />, audiencia: 'CFO · Dirección', categoria: 'financiero', color: 'from-emerald-600 to-teal-600' },
  { id: 'costos', label: 'Informe de Costos', desc: 'Estructura de costos y punto de equilibrio', icon: <PieChartIcon className="w-5 h-5" />, audiencia: 'CFO · Control de gestión', categoria: 'financiero', color: 'from-emerald-600 to-teal-600' },
  { id: 'rentabilidad', label: 'Informe de Rentabilidad', desc: 'Márgenes por producto, línea y cliente', icon: <TrendingUpIcon className="w-5 h-5" />, audiencia: 'CFO · Directores', categoria: 'financiero', color: 'from-emerald-600 to-teal-600' },
  // Operativos
  { id: 'operativo', label: 'Informe Operativo de Planta', desc: 'OEE, producción, eficiencia y paradas', icon: <FactoryIcon className="w-5 h-5" />, audiencia: 'Gerente de Planta', categoria: 'operativo', color: 'from-blue-600 to-cyan-600' },
  { id: 'calidad', label: 'Informe de Calidad', desc: 'Mermas, defectos, FPY y control de calidad', icon: <ShieldCheckIcon className="w-5 h-5" />, audiencia: 'Jefe de Calidad', categoria: 'operativo', color: 'from-blue-600 to-cyan-600' },
  { id: 'energia', label: 'Informe Energético', desc: 'Consumo, costo por unidad y tendencias', icon: <ActivityIcon className="w-5 h-5" />, audiencia: 'Gerencia · Operaciones', categoria: 'operativo', color: 'from-blue-600 to-cyan-600' },
  // Estratégicos
  { id: 'kpis', label: 'Panel de KPIs', desc: 'Todos los indicadores disponibles con semáforo', icon: <TargetIcon className="w-5 h-5" />, audiencia: 'Dirección general', categoria: 'estrategico', color: 'from-amber-600 to-orange-600' },
  { id: 'comparativo', label: 'Informe Comparativo', desc: 'Período actual vs anterior vs objetivo', icon: <BarChart3Icon className="w-5 h-5" />, audiencia: 'Dirección · Gerencia', categoria: 'estrategico', color: 'from-amber-600 to-orange-600' },
  { id: 'tendencias', label: 'Análisis de Tendencias', desc: 'Evolución histórica y proyecciones', icon: <ZapIcon className="w-5 h-5" />, audiencia: 'Dirección estratégica', categoria: 'estrategico', color: 'from-amber-600 to-orange-600' },
  // RRHH
  { id: 'rrhh', label: 'Informe de Recursos Humanos', desc: 'Ausentismo, rotación y productividad por empleado', icon: <HeartPulseIcon className="w-5 h-5" />, audiencia: 'RRHH · Dirección', categoria: 'rrhh', color: 'from-rose-600 to-pink-600' },
  // Inventario
  { id: 'inventario', label: 'Informe de Inventario', desc: 'Rotación, días de stock y riesgo de quiebre', icon: <PackageIcon className="w-5 h-5" />, audiencia: 'Logística · Operaciones', categoria: 'inventario', color: 'from-slate-600 to-slate-500' },
];

const CATEGORIAS: { id: string; label: string; color: string }[] = [
  { id: 'ejecutivo', label: 'Ejecutivos', color: 'text-violet-400' },
  { id: 'financiero', label: 'Financieros', color: 'text-emerald-400' },
  { id: 'operativo', label: 'Operativos', color: 'text-blue-400' },
  { id: 'estrategico', label: 'Estratégicos', color: 'text-amber-400' },
  { id: 'rrhh', label: 'RRHH', color: 'text-rose-400' },
  { id: 'inventario', label: 'Inventario', color: 'text-slate-400' },
];

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const TRIMESTRES = ['Q1 (Ene–Mar)', 'Q2 (Abr–Jun)', 'Q3 (Jul–Sep)', 'Q4 (Oct–Dic)'];
const SEMESTRES = ['S1 (Ene–Jun)', 'S2 (Jul–Dic)'];
const ANOS = Array.from({ length: 15 }, (_, i) => new Date().getFullYear() - 10 + i);

// ─── Step 1 — Tipo de reporte ─────────────────────────────────────────────────

function Step1({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className="text-lg font-bold text-white mb-1">¿Qué tipo de informe necesitás?</h3>
        <p className="text-sm text-slate-400">Seleccioná el informe según tu audiencia y objetivo</p>
      </div>
      {CATEGORIAS.map(cat => {
        const types = REPORT_TYPES.filter(t => t.categoria === cat.id);
        return (
          <div key={cat.id}>
            <p className={`text-xs font-bold uppercase tracking-wider mb-2 ${cat.color}`}>{cat.label}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {types.map(t => (
                <button
                  key={t.id}
                  onClick={() => onSelect(t.id)}
                  className={`relative flex items-start gap-3 p-3 rounded-xl border text-left transition-all ${
                    selected === t.id
                      ? 'border-indigo-500 bg-indigo-500/20 shadow-lg shadow-indigo-500/20'
                      : 'border-slate-700 bg-slate-800/60 hover:border-slate-500 hover:bg-slate-800'
                  }`}
                >
                  <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${t.color} flex items-center justify-center text-white shrink-0`}>
                    {t.icon}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white leading-tight">{t.label}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-snug line-clamp-2">{t.desc}</p>
                    <p className="text-[10px] text-slate-500 mt-1">{t.audiencia}</p>
                  </div>
                  {selected === t.id && (
                    <CheckCircle2Icon className="w-4 h-4 text-indigo-400 absolute top-2 right-2 shrink-0" />
                  )}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Step 2 — Período ─────────────────────────────────────────────────────────

function Step2({
  periodoTipo, mes, anio, trimestre, semestre,
  onChange
}: {
  periodoTipo: 'mensual'|'trimestral'|'semestral'|'anual';
  mes: number; anio: number; trimestre: number; semestre: number;
  onChange: (key: string, value: any) => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className="text-lg font-bold text-white mb-1">Período del informe</h3>
        <p className="text-sm text-slate-400">Configurá el alcance temporal del análisis</p>
      </div>

      {/* Tipo de período */}
      <div>
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Granularidad</p>
        <div className="grid grid-cols-4 gap-2">
          {(['mensual','trimestral','semestral','anual'] as const).map(p => (
            <button key={p} onClick={() => onChange('periodoTipo', p)}
              className={`py-2 px-3 rounded-lg text-sm font-medium transition-all capitalize ${
                periodoTipo === p
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-white'
              }`}>{p}</button>
          ))}
        </div>
      </div>

      {/* Año */}
      <div>
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Año</p>
        <div className="grid grid-cols-4 gap-2 max-h-[140px] overflow-y-auto pr-1" style={{ scrollbarWidth: 'thin' }}>
          {ANOS.map(a => (
            <button key={a} onClick={() => onChange('anio', a)}
              className={`py-2 px-2 rounded-lg text-sm font-bold transition-all ${
                anio === a ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-white'
              }`}>{a}</button>
          ))}
        </div>
      </div>

      {/* Selector según granularidad */}
      {periodoTipo === 'mensual' && (
        <div>
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Mes</p>
          <div className="grid grid-cols-4 gap-1.5">
            {MESES.map((m, i) => (
              <button key={i} onClick={() => onChange('mes', i + 1)}
                className={`py-2 rounded-lg text-xs font-medium transition-all ${
                  mes === i + 1 ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-white'
                }`}>{m.slice(0,3)}</button>
            ))}
          </div>
        </div>
      )}

      {periodoTipo === 'trimestral' && (
        <div>
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Trimestre</p>
          <div className="grid grid-cols-2 gap-2">
            {TRIMESTRES.map((t, i) => (
              <button key={i} onClick={() => onChange('trimestre', i + 1)}
                className={`py-3 rounded-xl text-sm font-semibold transition-all ${
                  trimestre === i + 1 ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-white'
                }`}>{t}</button>
            ))}
          </div>
        </div>
      )}

      {periodoTipo === 'semestral' && (
        <div>
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Semestre</p>
          <div className="grid grid-cols-2 gap-2">
            {SEMESTRES.map((s, i) => (
              <button key={i} onClick={() => onChange('semestre', i + 1)}
                className={`py-3 rounded-xl text-sm font-semibold transition-all ${
                  semestre === i + 1 ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-white'
                }`}>{s}</button>
            ))}
          </div>
        </div>
      )}

      {periodoTipo === 'anual' && (
        <div className="p-4 rounded-xl bg-indigo-500/10 border border-indigo-500/30">
          <p className="text-sm text-indigo-300 font-medium">Informe anual completo de {anio}</p>
          <p className="text-xs text-indigo-400/70 mt-1">Se analizarán todos los meses disponibles con datos</p>
        </div>
      )}
    </div>
  );
}

// ─── Step 3 — Formato y opciones ─────────────────────────────────────────────

function Step3({
  formato, nivelDetalle, idioma, incluirGraficos, incluirRecomendaciones, incluirAlerts,
  onChange
}: {
  formato: 'pdf'|'pptx'|'ambos';
  nivelDetalle: 'ejecutivo'|'detallado'|'completo';
  idioma: 'es'|'en';
  incluirGraficos: boolean;
  incluirRecomendaciones: boolean;
  incluirAlerts: boolean;
  onChange: (key: string, value: any) => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className="text-lg font-bold text-white mb-1">Formato y configuración</h3>
        <p className="text-sm text-slate-400">Elegí cómo querés recibir el informe</p>
      </div>

      {/* Formato */}
      <div>
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Formato de salida</p>
        <div className="grid grid-cols-3 gap-3">
          {[
            { id: 'pdf', label: 'PDF Ejecutivo', icon: <FileTextIcon className="w-5 h-5" />, desc: 'Documento para imprimir o enviar' },
            { id: 'pptx', label: 'PowerPoint', icon: <PresentationIcon className="w-5 h-5" />, desc: 'Presentación para reuniones' },
            { id: 'ambos', label: 'Ambos', icon: <FileSpreadsheetIcon className="w-5 h-5" />, desc: 'PDF + PPTX juntos' },
          ].map(f => (
            <button key={f.id} onClick={() => onChange('formato', f.id)}
              className={`flex flex-col items-center gap-2 p-4 rounded-xl border text-center transition-all ${
                formato === f.id
                  ? 'border-indigo-500 bg-indigo-500/20 text-white shadow-md'
                  : 'border-slate-700 bg-slate-800/60 text-slate-400 hover:border-slate-500 hover:text-white'
              }`}>
              {f.icon}
              <p className="text-sm font-semibold">{f.label}</p>
              <p className="text-[11px] opacity-70">{f.desc}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Nivel de detalle */}
      <div>
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Nivel de detalle</p>
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'ejecutivo', label: 'Ejecutivo', desc: 'Resumen de alto nivel, solo lo esencial' },
            { id: 'detallado', label: 'Detallado', desc: 'Análisis completo con desgloses' },
            { id: 'completo', label: 'Completo', desc: 'Todo: datos, gráficos, anexos' },
          ].map(n => (
            <button key={n.id} onClick={() => onChange('nivelDetalle', n.id)}
              className={`py-3 px-2 rounded-xl border text-center transition-all ${
                nivelDetalle === n.id
                  ? 'border-indigo-500 bg-indigo-500/20'
                  : 'border-slate-700 bg-slate-800/60 hover:border-slate-500'
              }`}>
              <p className={`text-sm font-semibold ${nivelDetalle === n.id ? 'text-white' : 'text-slate-400'}`}>{n.label}</p>
              <p className="text-[10px] text-slate-500 mt-0.5">{n.desc}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Idioma */}
      <div>
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Idioma</p>
        <div className="flex gap-2">
          {[{ id: 'es', label: '🇦🇷 Español' }, { id: 'en', label: '🇺🇸 English' }].map(l => (
            <button key={l.id} onClick={() => onChange('idioma', l.id)}
              className={`py-2 px-4 rounded-lg text-sm font-medium transition-all ${
                idioma === l.id ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-white'
              }`}>{l.label}</button>
          ))}
        </div>
      </div>

      {/* Opciones de contenido */}
      <div>
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Contenido a incluir</p>
        <div className="flex flex-col gap-2">
          {[
            { key: 'incluirGraficos', label: 'Gráficos y visualizaciones', value: incluirGraficos },
            { key: 'incluirRecomendaciones', label: 'Recomendaciones estratégicas IA', value: incluirRecomendaciones },
            { key: 'incluirAlerts', label: 'Alertas y riesgos detectados', value: incluirAlerts },
          ].map(opt => (
            <label key={opt.key} className="flex items-center gap-3 p-3 rounded-xl bg-slate-800/60 border border-slate-700 cursor-pointer hover:border-slate-500 transition-all">
              <div
                onClick={() => onChange(opt.key, !opt.value)}
                className={`w-5 h-5 rounded flex items-center justify-center border-2 transition-all cursor-pointer ${
                  opt.value ? 'bg-indigo-600 border-indigo-600' : 'border-slate-600'
                }`}
              >
                {opt.value && <CheckCircle2Icon className="w-3 h-3 text-white" />}
              </div>
              <span className="text-sm text-slate-300">{opt.label}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function ReportWizard({ open, onClose, onGenerate, loading = false }: ReportWizardProps) {
  const [step, setStep] = useState(1);
  const [config, setConfig] = useState<ReportConfig>({
    tipo: 'ejecutivo_mensual',
    label: 'Resumen Ejecutivo',
    periodoTipo: 'mensual',
    mes: new Date().getMonth() + 1,
    anio: new Date().getFullYear(),
    trimestre: 1,
    semestre: 1,
    formato: 'pdf',
    nivelDetalle: 'ejecutivo',
    idioma: 'es',
    incluirGraficos: true,
    incluirRecomendaciones: true,
    incluirAlerts: true,
  });

  const handleChange = (key: string, value: any) => {
    setConfig(prev => {
      if (key === 'tipo') {
        const found = REPORT_TYPES.find(t => t.id === value);
        return { ...prev, tipo: value, label: found?.label || value };
      }
      return { ...prev, [key]: value };
    });
  };

  const MESES_LABEL = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  const selectedType = REPORT_TYPES.find(t => t.id === config.tipo);

  const periodoLabel = () => {
    if (config.periodoTipo === 'mensual') return `${MESES_LABEL[config.mes - 1]} ${config.anio}`;
    if (config.periodoTipo === 'trimestral') return `Q${config.trimestre} ${config.anio}`;
    if (config.periodoTipo === 'semestral') return `S${config.semestre} ${config.anio}`;
    return `Año ${config.anio}`;
  };

  const canNext = step === 1 ? !!config.tipo : true;

  if (!open) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2 }}
          className="bg-[#0f172a] border border-slate-700 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center">
                <FileSpreadsheetIcon className="w-4 h-4 text-white" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">Generar Informe</p>
                <p className="text-xs text-slate-400">Paso {step} de 3</p>
              </div>
            </div>
            {/* Stepper */}
            <div className="hidden sm:flex items-center gap-2">
              {[1, 2, 3].map(s => (
                <React.Fragment key={s}>
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                    s < step ? 'bg-indigo-600 text-white' :
                    s === step ? 'bg-indigo-600 text-white ring-4 ring-indigo-600/30' :
                    'bg-slate-800 text-slate-500'
                  }`}>
                    {s < step ? <CheckCircle2Icon className="w-4 h-4" /> : s}
                  </div>
                  {s < 3 && <div className={`w-8 h-px ${s < step ? 'bg-indigo-600' : 'bg-slate-700'}`} />}
                </React.Fragment>
              ))}
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-all">
              <XIcon className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-6 py-5">
            <AnimatePresence mode="wait">
              <motion.div
                key={step}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.18 }}
              >
                {step === 1 && <Step1 selected={config.tipo} onSelect={(id) => handleChange('tipo', id)} />}
                {step === 2 && (
                  <Step2
                    periodoTipo={config.periodoTipo}
                    mes={config.mes}
                    anio={config.anio}
                    trimestre={config.trimestre || 1}
                    semestre={config.semestre || 1}
                    onChange={handleChange}
                  />
                )}
                {step === 3 && (
                  <Step3
                    formato={config.formato}
                    nivelDetalle={config.nivelDetalle}
                    idioma={config.idioma}
                    incluirGraficos={config.incluirGraficos}
                    incluirRecomendaciones={config.incluirRecomendaciones}
                    incluirAlerts={config.incluirAlerts}
                    onChange={handleChange}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-slate-800 shrink-0 flex items-center justify-between gap-4">
            {/* Resumen selección */}
            {step > 1 && (
              <div className="hidden sm:flex items-center gap-3 text-xs text-slate-400 min-w-0">
                {selectedType && (
                  <span className="flex items-center gap-1.5 bg-slate-800 px-2.5 py-1 rounded-lg truncate max-w-[160px]">
                    <span className="text-indigo-400">{selectedType.icon}</span>
                    {selectedType.label}
                  </span>
                )}
                {step > 2 && (
                  <span className="bg-slate-800 px-2.5 py-1 rounded-lg">{periodoLabel()}</span>
                )}
              </div>
            )}
            {step === 1 && <div />}

            <div className="flex items-center gap-2 ml-auto">
              {step > 1 && (
                <button
                  onClick={() => setStep(s => s - 1)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition-all"
                >
                  <ChevronLeftIcon className="w-4 h-4" /> Atrás
                </button>
              )}
              {step < 3 ? (
                <button
                  onClick={() => setStep(s => s + 1)}
                  disabled={!canNext}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-md shadow-indigo-600/30"
                >
                  Continuar <ChevronRightIcon className="w-4 h-4" />
                </button>
              ) : (
                <button
                  onClick={() => onGenerate(config)}
                  disabled={loading}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold bg-gradient-to-r from-violet-600 to-indigo-600 text-white hover:from-violet-500 hover:to-indigo-500 transition-all shadow-lg shadow-indigo-600/30 disabled:opacity-60"
                >
                  {loading ? (
                    <><Loader2Icon className="w-4 h-4 animate-spin" /> Generando…</>
                  ) : (
                    <><FileSpreadsheetIcon className="w-4 h-4" /> Generar Informe</>
                  )}
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
