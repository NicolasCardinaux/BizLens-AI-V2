import API_URL from '../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { AppLayout } from '../components/AppLayout';
import {
  SlidersHorizontalIcon,
  RefreshCwIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  DollarSignIcon,
  ZapIcon,
  PackageIcon,
  UsersIcon,
  AlertCircleIcon,
  CheckCircle2Icon,
  BarChart3Icon,
  TargetIcon,
  PlayIcon,
  InfoIcon,
  UploadCloudIcon,
  MinusIcon,
  CalendarIcon,
  ChevronDownIcon,
  RotateCcwIcon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  Legend,
} from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';

const meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

// ─── Types ────────────────────────────────────────────────────────────────────

interface CostBreakdown {
  periodo: { mes: number; anio: number };
  costo_total_unidad: number;
  componentes: Record<string, number>;
  porcentajes: Record<string, number>;
  unidades_producidas: number;
  disponible: boolean;
  mensaje?: string;
  margen_porcentaje?: number;
}

interface BreakEven {
  punto_equilibrio?: number;
  ingresos_actuales?: number;
  cubre?: boolean;
  distancia?: number;
  mensaje?: string;
}

interface SimulResult {
  costo_base: number;
  costo_nuevo: number;
  diferencia: number;
  diferencia_pct: number;
  ahorro_anual?: number;
  nuevo_margen_bruto?: number;
  nuevo_margen_porcentaje?: number;
  ingresos?: number;
}

// ─── Color palette for pie ─────────────────────────────────────────────────
const PIE_COLORS: Record<string, string> = {
  materia_prima: '#6366f1',
  mano_de_obra: '#3b82f6',
  energia: '#f59e0b',
  merma: '#ef4444',
  otros: '#64748b',
};
const PIE_LABELS: Record<string, string> = {
  materia_prima: 'Materia Prima',
  mano_de_obra: 'Mano de Obra',
  energia: 'Energía',
  merma: 'Merma',
  otros: 'Otros',
};

function formatCurrency(v: number) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(v);
}
function formatPct(v: number) { return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`; }

// ─── Slider component ─────────────────────────────────────────────────────────
function SliderInput({
  label, value, onChange, min, max, step, unit, icon: Icon, accentColor,
}: {
  label: string; value: number; onChange: (v: number) => void;
  min: number; max: number; step: number; unit: string;
  icon: React.ElementType; accentColor: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icon className={`w-4 h-4 ${accentColor}`} />
          <span className="text-sm font-medium text-textMain">{label}</span>
        </div>
        <span className={`text-sm font-bold tabular-nums ${accentColor}`}>{value}{unit}</span>
      </div>
      <input
        type="range"
        min={min} max={max} step={step}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
        className="w-full h-2 rounded-full appearance-none cursor-pointer bg-slate-200 dark:bg-slate-700 accent-indigo-600"
      />
      <div className="flex justify-between text-[10px] text-textMuted">
        <span>{min}{unit}</span>
        <span>{max}{unit}</span>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export function SimuladorPage() {
  const { apiFetch, activeTenant } = useAuth();
  const navigate = useNavigate();

  // Period
  const [mes, setMes] = useState(3);
  const [anio, setAnio] = useState(2025);
  const [isDateMenuOpen, setIsDateMenuOpen] = useState(false);
  const dateMenuRef = useRef<HTMLDivElement>(null);

  // Cost breakdown & break-even
  const [breakdown, setBreakdown] = useState<CostBreakdown | null>(null);
  const [breakEven, setBreakEven] = useState<BreakEven | null>(null);
  const [loadingBreakdown, setLoadingBreakdown] = useState(true);

  // Sim variables
  const [tasaMerma, setTasaMerma] = useState(5);
  const [variaciones, setVariaciones] = useState<Record<string, number>>({});
  const [nombreEscenario, setNombreEscenario] = useState('');
  const [simResult, setSimResult] = useState<SimulResult | null>(null);
  const [simLoading, setSimLoading] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [showExplanation, setShowExplanation] = useState(false);

  // Click outside date menu
  useEffect(() => {
    function h(e: MouseEvent) {
      if (dateMenuRef.current && !dateMenuRef.current.contains(e.target as Node)) setIsDateMenuOpen(false);
    }
    if (isDateMenuOpen) document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [isDateMenuOpen]);

  // Fetch breakdown & break-even
  useEffect(() => {
    const fetchData = async () => {
      setLoadingBreakdown(true);
      try {
        const [bRes, beRes] = await Promise.all([
          apiFetch(`${API_URL}/api/costs/breakdown?mes=${mes}&anio=${anio}`),
          apiFetch(`${API_URL}/api/costs/break-even?mes=${mes}&anio=${anio}`),
        ]);
        if (bRes.ok) setBreakdown(await bRes.json());
        else setBreakdown(null);
        if (beRes.ok) setBreakEven(await beRes.json());
        else setBreakEven(null);
      } catch { setBreakdown(null); setBreakEven(null); }
      finally { setLoadingBreakdown(false); }
    };
    fetchData();
  }, [mes, anio, activeTenant?.id]);

  // Build pie data
  const pieData = breakdown && breakdown.componentes
    ? Object.entries(breakdown.componentes)
        .filter(([, v]) => typeof v === 'number' && v > 0)
        .map(([key, val]) => {
          const normalizedKey = key.toLowerCase().replace(/ /g, '_').replace('costo_de_', '');
          return {
            name: key,
            value: val,
            pct: breakdown.porcentajes?.[key] || 0,
            color: PIE_COLORS[normalizedKey] || PIE_COLORS[key] || '#94a3b8',
          };
        })
    : [];

  // Simulate
  const handleSimulate = async () => {
    setSimLoading(true);
    setSimError(null);
    setSimResult(null);
    try {
      const res = await apiFetch(`${API_URL}/api/costs/simulate`, {
        method: 'POST',
        body: JSON.stringify({
          mes, anio,
          tasa_merma_objetivo: tasaMerma,
          variaciones,
          nombre_escenario: nombreEscenario || 'Simulación',
        }),
      });
      if (res.ok) setSimResult(await res.json());
      else {
        const errData = await res.json().catch(() => ({}));
        setSimError(errData.detail || 'Error al simular. Verificá que haya datos de costos cargados.');
      }
    } catch {
      setSimError('Error de conexión. Verificá que el servidor esté activo.');
    } finally {
      setSimLoading(false);
    }
  };

  const handleReset = () => {
    setTasaMerma(5);
    setVariaciones({});
    setNombreEscenario('');
    setSimResult(null);
    setSimError(null);
  };

  const saving = simResult ? simResult.costo_base - simResult.costo_nuevo : 0;

  return (
    <AppLayout breadcrumb="Inicio / Simulador de Escenarios" showChat={false}>
      <div className="flex flex-col gap-8 max-w-7xl mx-auto">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-cyan-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
              <SlidersHorizontalIcon className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-textMain">Simulador de Escenarios</h1>
              <p className="text-sm text-textMuted mt-0.5">Proyectá el impacto de cambios operativos sobre los costos y el margen</p>
            </div>
          </div>

          {/* Date selector */}
          <div className="relative" ref={dateMenuRef}>
            <button
              onClick={() => setIsDateMenuOpen(!isDateMenuOpen)}
              className="flex items-center gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 py-2.5 rounded-xl hover:border-slate-300 dark:hover:border-slate-600 transition-all text-sm font-medium shadow-sm"
            >
              <CalendarIcon className="w-4 h-4 text-primary" />
              <span className="text-textMain">{meses[mes - 1]} {anio}</span>
              <ChevronDownIcon className={`w-4 h-4 text-slate-400 transition-transform ${isDateMenuOpen ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence>
              {isDateMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.96 }}
                  transition={{ duration: 0.15 }}
                  className="absolute right-0 top-12 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 p-4 w-[280px]"
                >
                  <p className="text-xs font-semibold text-textMuted uppercase mb-2">Mes</p>
                  <div className="grid grid-cols-3 gap-1.5 mb-4">
                    {meses.map((m, i) => (
                      <button key={i} onClick={() => setMes(i + 1)}
                        className={`text-xs py-1.5 rounded-lg transition-all font-medium ${mes === i + 1 ? 'bg-primary text-white shadow-sm' : 'hover:bg-slate-100 dark:hover:bg-slate-700 text-textMain'}`}
                      >{m.substring(0, 3)}</button>
                    ))}
                  </div>
                  <p className="text-xs font-semibold text-textMuted uppercase mb-2">Año</p>
                  <div className="grid grid-cols-3 gap-1.5 max-h-[120px] overflow-y-auto pr-1" style={{ scrollbarWidth: 'thin' }}>
                    {Array.from({ length: 15 }, (_, i) => new Date().getFullYear() - 10 + i).map(y => (
                      <button
                        key={y}
                        onClick={() => { setAnio(y); setIsDateMenuOpen(false); }}
                        className={`text-xs py-1.5 rounded-lg transition-all font-medium ${anio === y ? 'bg-primary text-white shadow-sm' : 'hover:bg-slate-100 text-textMain'}`}
                      >{y}</button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
        
        {/* ── Explicación de Uso ── */}
        <div className="bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800/30 rounded-2xl shadow-sm overflow-hidden transition-colors">
          <button 
            onClick={() => setShowExplanation(!showExplanation)}
            className="w-full flex items-center justify-between p-4 focus:outline-none hover:bg-indigo-100/50 dark:hover:bg-indigo-900/40 transition-colors text-left"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center shrink-0">
                <InfoIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              </div>
              <h3 className="font-bold text-indigo-900 dark:text-indigo-300 text-sm">¿Cómo funciona esta sección?</h3>
            </div>
            <motion.div animate={{ rotate: showExplanation ? 180 : 0 }}>
              <ChevronDownIcon className="w-5 h-5 text-indigo-500 dark:text-indigo-400" />
            </motion.div>
          </button>
          
          <AnimatePresence>
            {showExplanation && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                <div className="px-5 pb-5 pt-1 border-t border-indigo-100 dark:border-indigo-800/30">
                  <p className="text-sm text-indigo-800 dark:text-indigo-200 leading-relaxed mb-3">
                    El Simulador toma automáticamente todos los Excels (Producción, Finanzas, RRHH y otros módulos) que ya subiste y consolidaste en <strong>Ingesta de Datos</strong> para el mes seleccionado.
                  </p>
                  <ul className="text-sm text-indigo-800 dark:text-indigo-200 space-y-1.5 list-disc list-inside">
                    <li><strong className="font-semibold">Columna 1:</strong> Te muestra la foto real de tus costos para ese mes.</li>
                    <li><strong className="font-semibold">Columna 2:</strong> Detecta dinámicamente qué costos tenés y te arma <em>sliders</em> para que proyectes aumentos o ahorros hipotéticos.</li>
                    <li><strong className="font-semibold">Columna 3:</strong> Calcula al instante cómo impactarían esos cambios en tu rentabilidad final.</li>
                  </ul>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {loadingBreakdown ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <RefreshCwIcon className="w-8 h-8 text-primary animate-spin" />
            <p className="text-sm text-textMuted">Cargando datos de costos...</p>
          </div>
        ) : (
          <div className="flex flex-col gap-6">

            {/* ── Main 3-column grid ── */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

              {/* LEFT: Costo Base */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <BarChart3Icon className="w-4 h-4 text-primary" />
                  <h2 className="font-bold text-textMain text-sm">Estructura de Costos Base</h2>
                </div>
                {!breakdown || pieData.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 px-5 gap-3 text-center">
                    <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                      <PackageIcon className="w-6 h-6 text-slate-400" />
                    </div>
                    <p className="text-sm font-semibold text-textMain">Sin datos de costos</p>
                    <p className="text-xs text-textMuted">El simulador requiere que los datos operativos y financieros estén procesados para el mes seleccionado.</p>
                  </div>
                ) : (
                  <div className="p-4">
                    <div className="h-[200px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={pieData}
                            cx="50%" cy="50%"
                            innerRadius={55} outerRadius={90}
                            paddingAngle={2}
                            dataKey="value"
                          >
                            {pieData.map((entry, i) => (
                              <Cell key={i} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(value: number) => formatCurrency(value)}
                            labelStyle={{ fontWeight: 700 }}
                            contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    {/* Total */}
                    <div className="text-center mb-4 -mt-2">
                      <p className="text-xs text-textMuted uppercase tracking-wider font-semibold">Costo total por unidad</p>
                      <p className="text-2xl font-bold text-textMain">{formatCurrency(breakdown.costo_total_unidad)}</p>
                    </div>
                    {/* Legend */}
                    <div className="space-y-2">
                      {pieData.map((d, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                          <span className="text-xs text-textMuted flex-1">{d.name}</span>
                          <span className="text-xs font-bold text-textMain">{d.pct.toFixed(1)}%</span>
                          <span className="text-xs text-textMuted">{formatCurrency(d.value)}</span>
                        </div>
                      ))}
                    </div>
                    {breakdown.margen_porcentaje != null && (
                      <div className={`mt-4 rounded-xl p-3 flex items-center justify-between ${breakdown.margen_porcentaje >= 0 ? 'bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-800/30' : 'bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-800/30'}`}>
                        <span className={`text-xs font-semibold ${breakdown.margen_porcentaje >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>Margen Bruto</span>
                        <span className={`text-sm font-bold ${breakdown.margen_porcentaje >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                          {breakdown.margen_porcentaje.toFixed(1)}%
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* CENTER: Variables de Simulación */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontalIcon className="w-4 h-4 text-indigo-600" />
                    <h2 className="font-bold text-textMain text-sm">Variables de Simulación</h2>
                  </div>
                  <button onClick={handleReset} title="Resetear" className="p-1.5 rounded-lg text-textMuted hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                    <RotateCcwIcon className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-5 flex flex-col gap-6">
                  {/* Nombre */}
                  <div>
                    <label className="text-xs font-semibold text-textMuted uppercase tracking-wider block mb-1.5">Nombre del escenario</label>
                    <input
                      type="text"
                      value={nombreEscenario}
                      onChange={e => setNombreEscenario(e.target.value)}
                      placeholder="ej. Optimización energética Q2"
                      className="w-full text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-textMain placeholder:text-textMuted transition-all"
                    />
                  </div>

                  {pieData.map(d => {
                    if (d.name === 'Costo de Merma') {
                      return (
                        <SliderInput
                          key="merma"
                          label="Tasa de merma objetivo"
                          value={tasaMerma} onChange={setTasaMerma}
                          min={0} max={20} step={0.5} unit="%"
                          icon={PackageIcon} accentColor="text-red-500"
                        />
                      );
                    }
                    
                    let Icon = ZapIcon;
                    let color = "text-indigo-500";
                    if (d.name.includes("Materia Prima")) { Icon = PackageIcon; color = "text-indigo-500"; }
                    else if (d.name.includes("Mano de Obra")) { Icon = UsersIcon; color = "text-blue-500"; }
                    else if (d.name.includes("Energía")) { Icon = ZapIcon; color = "text-amber-500"; }
                    else { Icon = DollarSignIcon; color = "text-emerald-500"; }
                    
                    return (
                      <SliderInput
                        key={d.name}
                        label={`Variación ${d.name.toLowerCase()}`}
                        value={variaciones[d.name] || 0}
                        onChange={v => setVariaciones(prev => ({ ...prev, [d.name]: v }))}
                        min={-50} max={100} step={1} unit="%"
                        icon={Icon} accentColor={color}
                      />
                    );
                  })}

                  <button
                    onClick={handleSimulate}
                    disabled={simLoading}
                    className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-700 hover:to-cyan-700 disabled:opacity-60 disabled:cursor-not-allowed text-white py-3 rounded-xl text-sm font-bold transition-all shadow-lg shadow-indigo-500/20 hover:-translate-y-0.5 active:translate-y-0"
                  >
                    {simLoading ? (
                      <><RefreshCwIcon className="w-4 h-4 animate-spin" /> Calculando...</>
                    ) : (
                      <><PlayIcon className="w-4 h-4" /> Simular escenario</>
                    )}
                  </button>
                  {simError && (
                    <div className="flex items-start gap-2 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/30 rounded-xl p-3">
                      <AlertCircleIcon className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                      <p className="text-xs text-red-700 dark:text-red-400">{simError}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT: Resultado */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <TargetIcon className="w-4 h-4 text-emerald-600" />
                  <h2 className="font-bold text-textMain text-sm">Resultado Proyectado</h2>
                </div>
                {!simResult ? (
                  <div className="flex flex-col items-center justify-center py-16 px-5 gap-3 text-center">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-100 to-cyan-100 dark:from-indigo-900/30 dark:to-cyan-900/30 flex items-center justify-center">
                      <SlidersHorizontalIcon className="w-8 h-8 text-indigo-500" />
                    </div>
                    <p className="text-sm font-semibold text-textMain">Ajustá los parámetros</p>
                    <p className="text-xs text-textMuted leading-relaxed">Mové los sliders y hacé clic en "Simular" para ver el impacto en los costos</p>
                  </div>
                ) : (
                  <div className="p-5 flex flex-col gap-4">
                    {nombreEscenario && (
                      <div className="bg-indigo-50 dark:bg-indigo-900/20 rounded-xl px-3 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800/30">
                        📋 {nombreEscenario}
                      </div>
                    )}

                    {/* Costo base vs nuevo */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 text-center">
                        <p className="text-xs text-textMuted font-semibold uppercase tracking-wider mb-1">Costo base</p>
                        <p className="text-xl font-bold text-textMain">{formatCurrency(simResult.costo_base)}</p>
                      </div>
                      <div className={`rounded-xl p-3 text-center ${simResult.costo_nuevo < simResult.costo_base ? 'bg-emerald-50 dark:bg-emerald-900/20' : 'bg-red-50 dark:bg-red-900/20'}`}>
                        <p className="text-xs text-textMuted font-semibold uppercase tracking-wider mb-1">Costo nuevo</p>
                        <p className={`text-xl font-bold ${simResult.costo_nuevo < simResult.costo_base ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                          {formatCurrency(simResult.costo_nuevo)}
                        </p>
                      </div>
                    </div>

                    {/* Diferencia */}
                    <div className={`rounded-xl p-4 flex items-center gap-3 ${saving >= 0 ? 'bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-800/30' : 'bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-800/30'}`}>
                      {saving >= 0
                        ? <TrendingDownIcon className="w-7 h-7 text-emerald-600 shrink-0" />
                        : <TrendingUpIcon className="w-7 h-7 text-red-500 shrink-0" />
                      }
                      <div>
                        <p className="text-xs font-semibold text-textMuted uppercase">Diferencia en costos</p>
                        <p className={`text-2xl font-bold ${saving >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                          {saving >= 0 ? '' : '+'}{formatCurrency(Math.abs(simResult.diferencia))}
                        </p>
                        <p className={`text-xs font-bold ${saving >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                          {saving >= 0 ? '↓' : '↑'} {Math.abs(simResult.diferencia_pct).toFixed(1)}% vs base
                        </p>
                      </div>
                    </div>

                    {/* Visual bar comparison */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-textMuted mb-1">
                        <span>Costo base</span>
                        <span>Costo nuevo</span>
                      </div>
                      <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-3 overflow-hidden">
                        <div
                          className={`h-3 rounded-full transition-all duration-700 ${simResult.costo_nuevo <= simResult.costo_base ? 'bg-emerald-500' : 'bg-red-500'}`}
                          style={{ width: `${Math.min((simResult.costo_nuevo / (simResult.costo_base || 1)) * 100, 100)}%` }}
                        />
                      </div>
                    </div>

                    {/* Ahorro anual */}
                    {simResult.ahorro_anual != null && (
                      <div className={`rounded-xl p-3 flex items-center gap-2 ${simResult.ahorro_anual >= 0 ? 'bg-emerald-500/10 border border-emerald-500/20' : 'bg-red-500/10 border border-red-500/20'}`}>
                        <DollarSignIcon className={`w-4 h-4 shrink-0 ${simResult.ahorro_anual >= 0 ? 'text-emerald-500' : 'text-red-500'}`} />
                        <div>
                          <p className="text-xs text-textMuted font-medium">{simResult.ahorro_anual >= 0 ? 'Ahorro anual estimado' : 'Costo adicional anual'}</p>
                          <p className={`font-bold text-sm ${simResult.ahorro_anual >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                            {formatCurrency(Math.abs(simResult.ahorro_anual))}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Nuevo margen */}
                    {simResult.nuevo_margen_porcentaje != null && (
                      <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 flex items-center justify-between">
                        <div>
                          <p className="text-xs text-textMuted font-semibold uppercase tracking-wider">Nuevo margen bruto</p>
                          {simResult.nuevo_margen_bruto != null && (
                            <p className="text-xs text-textMuted">{formatCurrency(simResult.nuevo_margen_bruto)}</p>
                          )}
                        </div>
                        <p className={`text-xl font-bold ${simResult.nuevo_margen_porcentaje >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                          {simResult.nuevo_margen_porcentaje.toFixed(1)}%
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* ── Punto de Equilibrio ── */}
            {breakEven && (
              <div className={`rounded-2xl border p-5 ${breakEven.cubre ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/40' : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800/40'}`}>
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${breakEven.cubre ? 'bg-emerald-100 dark:bg-emerald-900/40' : 'bg-red-100 dark:bg-red-900/40'}`}>
                    {breakEven.cubre
                      ? <CheckCircle2Icon className="w-6 h-6 text-emerald-600" />
                      : <AlertCircleIcon className="w-6 h-6 text-red-500" />
                    }
                  </div>
                  <div className="flex-1">
                    <p className={`font-bold text-sm ${breakEven.cubre ? 'text-emerald-800 dark:text-emerald-300' : 'text-red-800 dark:text-red-300'}`}>
                      Punto de Equilibrio — {meses[mes - 1]} {anio}
                    </p>
                    {breakEven.punto_equilibrio != null && (
                      <p className={`text-xs mt-0.5 ${breakEven.cubre ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                        Break-even: <strong>{formatCurrency(breakEven.punto_equilibrio)}</strong>
                        {breakEven.ingresos_actuales != null && (
                          <> · Ingresos actuales: <strong>{formatCurrency(breakEven.ingresos_actuales)}</strong></>
                        )}
                      </p>
                    )}
                    {breakEven.mensaje && (
                      <p className={`text-xs mt-1 ${breakEven.cubre ? 'text-emerald-600 dark:text-emerald-500' : 'text-red-600 dark:text-red-500'}`}>{breakEven.mensaje}</p>
                    )}
                  </div>
                  {breakEven.distancia != null && (
                    <div className={`text-right ${breakEven.cubre ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                      <p className="text-xs font-semibold text-textMuted">Margen sobre BE</p>
                      <p className="text-xl font-bold">{breakEven.cubre ? '+' : '-'}{formatCurrency(Math.abs(breakEven.distancia))}</p>
                    </div>
                  )}
                </div>
              </div>
            )}

          </div>
        )}
      </div>
    </AppLayout>
  );
}
