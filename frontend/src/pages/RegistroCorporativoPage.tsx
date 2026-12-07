import API_URL from '../config/api';
import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BrainIcon, BuildingIcon, UserIcon, LockIcon, MailIcon,
  CheckCircleIcon, ArrowRightIcon, SparklesIcon, ShieldCheckIcon,
  ZapIcon, EyeIcon, EyeOffIcon, PaletteIcon
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

const PLANS = [
  { id: 'trial', label: 'Trial Gratuito', desc: '14 días, 100 consultas IA', color: 'border-slate-300 dark:border-slate-600', selected: 'border-primary bg-primary/5' },
  { id: 'starter', label: 'Starter', desc: '$49 USD/mes · 1.000 consultas', color: 'border-slate-300 dark:border-slate-600', selected: 'border-sky-500 bg-sky-500/5' },
  { id: 'business', label: 'Business ⭐', desc: '$149 USD/mes · 5.000 consultas', color: 'border-slate-300 dark:border-slate-600', selected: 'border-indigo-500 bg-indigo-500/5' },
];

const FEATURES = [
  { icon: ShieldCheckIcon, text: 'Datos 100% aislados por empresa (RLS)' },
  { icon: ZapIcon, text: 'Motor IA Cloud o Local (On-Premise)' },
  { icon: BrainIcon, text: 'Chat IA con trazabilidad de fuentes' },
  { icon: BuildingIcon, text: 'Multi-empresa con un solo usuario' },
];

export function RegistroCorporativoPage() {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState({
    nombre_empresa:  '',
    nombre_usuario:  '',
    email:           '',
    password:        '',
    confirmPassword: '',
    plan:            'trial',
    color_marca:     '#4F46E5',
  });
  const [showPass, setShowPass]       = useState(false);
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState('');
  const [success, setSuccess]         = useState(false);

  const update = (k: keyof typeof form, v: string) => setForm(p => ({ ...p, [k]: v }));

  const validateStep1 = () => {
    if (!form.nombre_empresa.trim()) return 'Ingresá el nombre de tu empresa.';
    if (!form.nombre_usuario.trim()) return 'Ingresá tu nombre.';
    if (!form.email.includes('@'))   return 'Email inválido.';
    return '';
  };

  const validateStep2 = () => {
    if (form.password.length < 8)          return 'La contraseña debe tener al menos 8 caracteres.';
    if (form.password !== form.confirmPassword) return 'Las contraseñas no coinciden.';
    return '';
  };

  const handleStep1 = () => {
    const err = validateStep1();
    if (err) { setError(err); return; }
    setError('');
    setStep(2);
  };

  const handleSubmit = async () => {
    const err = validateStep2();
    if (err) { setError(err); return; }
    setError('');
    setLoading(true);

    try {
      const res = await fetch(`${API_URL}/api/onboarding/register-company`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre_empresa:  form.nombre_empresa,
          nombre_usuario:  form.nombre_usuario,
          email:           form.email,
          password:        form.password,
          plan:            form.plan,
          color_marca:     form.color_marca,
        }),
      });

      const data = await res.json();
      if (!res.ok) { setError(data.detail || 'Error al registrar.'); setLoading(false); return; }

      setSuccess(true);
      // Auto-login
      setTimeout(async () => {
        await login(form.email, form.password);
        navigate('/dashboard');
      }, 2000);
    } catch {
      setError('Error de conexión. Verificá que el servidor esté activo.');
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 flex">

      {/* ── Left panel: Features ── */}
      <div className="hidden lg:flex flex-col justify-between w-[420px] shrink-0 p-12 border-r border-white/5">
        <div>
          <Link to="/" className="flex items-center gap-3 mb-16 group">
            <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center shadow-lg shadow-primary/30 group-hover:scale-105 transition-transform">
              <BrainIcon className="w-5 h-5 text-white" />
            </div>
            <span className="text-xl font-bold text-white">BizLens AI</span>
          </Link>

          <h2 className="text-3xl font-bold text-white leading-tight mb-4">
            Tu empresa. <br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-sky-400">Tu IA. Tu datos.</span>
          </h2>
          <p className="text-slate-400 text-sm leading-relaxed mb-10">
            Registrá tu empresa y empezá a usar Business Intelligence con IA en minutos. Sin tarjeta de crédito.
          </p>

          <div className="space-y-4">
            {FEATURES.map(({ icon: Icon, text }) => (
              <div key={text} className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-indigo-400" />
                </div>
                <span className="text-sm text-slate-300">{text}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs text-slate-600">
          ¿Ya tenés cuenta? <Link to="/login" className="text-indigo-400 hover:text-indigo-300 transition-colors">Iniciar sesión</Link>
        </p>
      </div>

      {/* ── Right panel: Form ── */}
      <div className="flex-1 flex items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md"
        >

          {/* Mobile logo */}
          <div className="flex items-center gap-2 mb-8 lg:hidden">
            <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center">
              <BrainIcon className="w-4 h-4 text-white" />
            </div>
            <span className="font-bold text-white text-lg">BizLens AI</span>
          </div>

          <AnimatePresence mode="wait">
            {success ? (
              <motion.div key="success" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
                className="text-center py-12"
              >
                <div className="w-20 h-20 bg-emerald-500/10 border-2 border-emerald-500/30 rounded-full flex items-center justify-center mx-auto mb-6">
                  <CheckCircleIcon className="w-10 h-10 text-emerald-400" />
                </div>
                <h2 className="text-2xl font-bold text-white mb-3">¡Empresa creada!</h2>
                <p className="text-slate-400 mb-2">
                  <strong className="text-white">{form.nombre_empresa}</strong> está lista.
                </p>
                <p className="text-sm text-slate-500">Iniciando sesión automáticamente...</p>
                <div className="mt-6 flex justify-center">
                  <div className="w-6 h-6 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
                </div>
              </motion.div>
            ) : (
              <motion.div key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                {/* Step indicator */}
                <div className="flex items-center gap-3 mb-8">
                  <div className="flex items-center gap-2 text-sm">
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${step >= 1 ? 'bg-primary text-white' : 'bg-white/10 text-slate-400'}`}>1</div>
                    <span className={`font-medium ${step === 1 ? 'text-white' : 'text-slate-500'}`}>Tu empresa</span>
                  </div>
                  <div className="flex-1 h-px bg-white/10" />
                  <div className="flex items-center gap-2 text-sm">
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${step >= 2 ? 'bg-primary text-white' : 'bg-white/10 text-slate-400'}`}>2</div>
                    <span className={`font-medium ${step === 2 ? 'text-white' : 'text-slate-500'}`}>Tu cuenta</span>
                  </div>
                </div>

                <div className="bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl p-8 shadow-2xl">
                  <h1 className="text-xl font-bold text-white mb-1">
                    {step === 1 ? 'Datos de la empresa' : 'Creá tu contraseña'}
                  </h1>
                  <p className="text-sm text-slate-400 mb-6">
                    {step === 1 ? 'Completá la información de tu organización.' : 'Ya casi terminamos. Elegí una contraseña segura.'}
                  </p>

                  {error && (
                    <div className="mb-4 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-400">
                      {error}
                    </div>
                  )}

                  <AnimatePresence mode="wait">
                    {step === 1 ? (
                      <motion.div key="step1" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} className="space-y-4">
                        {/* Nombre empresa */}
                        <div>
                          <label className="text-sm font-semibold text-slate-300 mb-1.5 block">Nombre de la empresa *</label>
                          <div className="relative">
                            <BuildingIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                            <input type="text" value={form.nombre_empresa}
                              onChange={e => update('nombre_empresa', e.target.value)}
                              onKeyDown={e => e.key === 'Enter' && handleStep1()}
                              placeholder="Toyota Argentina SA"
                              className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 focus:border-primary/50 focus:bg-white/8 rounded-xl text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-primary/30 transition-all"
                            />
                          </div>
                        </div>

                        {/* Nombre usuario */}
                        <div>
                          <label className="text-sm font-semibold text-slate-300 mb-1.5 block">Tu nombre *</label>
                          <div className="relative">
                            <UserIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                            <input type="text" value={form.nombre_usuario}
                              onChange={e => update('nombre_usuario', e.target.value)}
                              onKeyDown={e => e.key === 'Enter' && handleStep1()}
                              placeholder="Juan García"
                              className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 focus:border-primary/50 rounded-xl text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-primary/30 transition-all"
                            />
                          </div>
                        </div>

                        {/* Email */}
                        <div>
                          <label className="text-sm font-semibold text-slate-300 mb-1.5 block">Email corporativo *</label>
                          <div className="relative">
                            <MailIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                            <input type="email" value={form.email}
                              onChange={e => update('email', e.target.value)}
                              onKeyDown={e => e.key === 'Enter' && handleStep1()}
                              placeholder="juan@toyota.com.ar"
                              className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 focus:border-primary/50 rounded-xl text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-primary/30 transition-all"
                            />
                          </div>
                        </div>

                        {/* Plan selector */}
                        <div>
                          <label className="text-sm font-semibold text-slate-300 mb-2 block">Plan inicial</label>
                          <div className="space-y-2">
                            {PLANS.map(p => (
                              <label key={p.id} onClick={() => update('plan', p.id)}
                                className={`flex items-center gap-3 p-3 border-2 rounded-xl cursor-pointer transition-all ${form.plan === p.id ? p.selected : 'border-white/10 hover:border-white/20'}`}>
                                <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${form.plan === p.id ? 'border-primary' : 'border-slate-600'}`}>
                                  {form.plan === p.id && <div className="w-2 h-2 bg-primary rounded-full" />}
                                </div>
                                <div>
                                  <p className="text-sm font-semibold text-white">{p.label}</p>
                                  <p className="text-xs text-slate-400">{p.desc}</p>
                                </div>
                              </label>
                            ))}
                          </div>
                        </div>

                        {/* Color marca */}
                        <div>
                          <label className="text-sm font-semibold text-slate-300 mb-1.5 block flex items-center gap-1.5">
                            <PaletteIcon className="w-4 h-4" /> Color de marca (opcional)
                          </label>
                          <div className="flex items-center gap-3">
                            <input type="color" value={form.color_marca} onChange={e => update('color_marca', e.target.value)}
                              className="w-10 h-10 rounded-lg cursor-pointer border-0 bg-transparent" />
                            <span className="text-xs font-mono text-slate-400">{form.color_marca}</span>
                          </div>
                        </div>

                        <button onClick={handleStep1}
                          className="w-full flex items-center justify-center gap-2 py-3 bg-primary hover:bg-primary/90 text-white font-bold rounded-xl transition-all shadow-lg shadow-primary/25 active:scale-98 mt-2">
                          Continuar <ArrowRightIcon className="w-4 h-4" />
                        </button>
                      </motion.div>
                    ) : (
                      <motion.div key="step2" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} className="space-y-4">
                        <div>
                          <label className="text-sm font-semibold text-slate-300 mb-1.5 block">Contraseña *</label>
                          <div className="relative">
                            <LockIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                            <input type={showPass ? 'text' : 'password'} value={form.password}
                              onChange={e => update('password', e.target.value)}
                              placeholder="Mínimo 8 caracteres"
                              className="w-full pl-10 pr-10 py-3 bg-white/5 border border-white/10 focus:border-primary/50 rounded-xl text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-primary/30 transition-all"
                            />
                            <button onClick={() => setShowPass(!showPass)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300">
                              {showPass ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                            </button>
                          </div>
                          {/* Strength bar */}
                          <div className="flex gap-1 mt-2">
                            {[8, 12, 16].map((len, i) => (
                              <div key={i} className={`h-1 flex-1 rounded-full transition-colors ${form.password.length >= len ? ['bg-red-500','bg-amber-500','bg-emerald-500'][i] : 'bg-white/10'}`} />
                            ))}
                          </div>
                        </div>
                        <div>
                          <label className="text-sm font-semibold text-slate-300 mb-1.5 block">Confirmá la contraseña *</label>
                          <div className="relative">
                            <LockIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                            <input type="password" value={form.confirmPassword}
                              onChange={e => update('confirmPassword', e.target.value)}
                              onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                              placeholder="Repetí tu contraseña"
                              className={`w-full pl-10 pr-4 py-3 bg-white/5 border rounded-xl text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-1 transition-all ${
                                form.confirmPassword && form.password !== form.confirmPassword
                                  ? 'border-red-500/50 focus:ring-red-500/30'
                                  : 'border-white/10 focus:border-primary/50 focus:ring-primary/30'
                              }`}
                            />
                          </div>
                          {form.confirmPassword && form.password !== form.confirmPassword && (
                            <p className="text-xs text-red-400 mt-1">Las contraseñas no coinciden.</p>
                          )}
                        </div>

                        <div className="flex gap-3 mt-2">
                          <button onClick={() => { setStep(1); setError(''); }}
                            className="flex-1 py-3 border border-white/10 text-slate-300 hover:text-white hover:border-white/20 font-semibold rounded-xl transition-all text-sm">
                            ← Volver
                          </button>
                          <button onClick={handleSubmit} disabled={loading}
                            className="flex-1 flex items-center justify-center gap-2 py-3 bg-primary hover:bg-primary/90 text-white font-bold rounded-xl transition-all shadow-lg shadow-primary/25 disabled:opacity-60">
                            {loading
                              ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                              : <SparklesIcon className="w-4 h-4" />
                            }
                            {loading ? 'Creando...' : 'Crear empresa'}
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <p className="text-center text-xs text-slate-600 mt-4">
                  ¿Ya tenés cuenta?{' '}
                  <Link to="/login" className="text-indigo-400 hover:text-indigo-300 transition-colors">
                    Iniciar sesión
                  </Link>
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  );
}
