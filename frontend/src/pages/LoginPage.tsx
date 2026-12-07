import React, { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { MailIcon, EyeIcon, EyeOffIcon, BrainIcon, AlertTriangleIcon } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';
import { ParticleBackground } from '../components/ParticleBackground';

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isExpired = Boolean(searchParams.get('expired'));
  const { login } = useAuth() as any;
  const [email, setEmail] = useState(() => localStorage.getItem('bizlens_remembered_email') || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => localStorage.getItem('bizlens_remember_me') === 'true');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    
    const success = await login(email, password, rememberMe);
    if (success) {
      navigate('/dashboard');
    } else {
      setError('Credenciales incorrectas');
    }
    setLoading(false);
  };
  return (
    <div className="flex min-h-screen w-full bg-surface">
      {/* Left Side - Abstract Graphic */}
      <div className="hidden lg:flex w-1/2 bg-gradient-to-br from-[#0F52BA] to-[#1976D2] relative overflow-hidden items-center justify-center p-12 group">
        <ParticleBackground />
        {/* Abstract Pattern overlay */}
        <div className="absolute inset-0 opacity-20 transition-all duration-1000 ease-out group-hover:scale-105 group-hover:opacity-30">
          <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <pattern
                id="grid"
                width="40"
                height="40"
                patternUnits="userSpaceOnUse">
                
                <path
                  d="M 40 0 L 0 0 0 40"
                  fill="none"
                  stroke="white"
                  strokeWidth="1" />
                
              </pattern>
              <pattern
                id="dots"
                width="20"
                height="20"
                patternUnits="userSpaceOnUse">
                
                <circle cx="2" cy="2" r="2" fill="white" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#grid)" />
            <rect width="100%" height="100%" fill="url(#dots)" />

            {/* Neural network abstract lines */}
            <path
              d="M100,100 L300,200 L500,150 L700,300"
              fill="none"
              stroke="white"
              strokeWidth="2"
              opacity="0.5" />
            
            <path
              d="M200,400 L400,300 L600,450 L800,200"
              fill="none"
              stroke="white"
              strokeWidth="2"
              opacity="0.5" />
            
            <circle cx="300" cy="200" r="6" fill="white" />
            <circle cx="500" cy="150" r="6" fill="white" />
            <circle cx="400" cy="300" r="6" fill="white" />
            <circle cx="600" cy="450" r="6" fill="white" />
          </svg>
        </div>

        <motion.div
          initial={{
            opacity: 0,
            y: 20
          }}
          animate={{
            opacity: 1,
            y: 0
          }}
          transition={{
            delay: 0.2,
            duration: 0.8
          }}
          className="relative z-10 text-center max-w-lg">
          
          <h1 className="text-4xl md:text-5xl font-bold text-white leading-tight">
            Inteligencia Artificial para tu fábrica.
            <br />
            <span className="text-blue-200">Centraliza. Analiza. Decide.</span>
          </h1>
        </motion.div>
      </div>

      {/* Right Side - Login Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-4 sm:p-8">
        <motion.div
          initial={{
            opacity: 0,
            x: 20
          }}
          animate={{
            opacity: 1,
            x: 0
          }}
          transition={{
            duration: 0.5
          }}
          className="w-full max-w-[400px]">
          
          <div className="flex items-center gap-2 text-primary font-bold text-2xl mb-10">
            <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center">
              <BrainIcon className="w-6 h-6 text-white" />
            </div>
            <span className="text-textMain">
              BizLens <span className="text-primary">AI</span>
            </span>
          </div>

          <h1 className="text-2xl font-bold text-textMain mb-8">
            Iniciar Sesión en su cuenta
          </h1>

          {isExpired && (
            <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-600 dark:text-amber-400 px-4 py-3 rounded-xl text-sm font-medium mb-6 flex items-start gap-2">
              <AlertTriangleIcon className="w-5 h-5 shrink-0 mt-0.5" />
              <span>Tu sesión ha expirado por inactividad. Por favor, vuelve a ingresar.</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5" autoComplete="off">
            {/* Hack para evitar el autocompletado agresivo del navegador */}
            <input type="email" name="fake-email" style={{ display: 'none' }} aria-hidden="true" />
            <input type="password" name="fake-password" style={{ display: 'none' }} aria-hidden="true" />
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-textMuted block">
                Correo corporativo
              </label>
              <div className="relative">
                <MailIcon className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  autoComplete="off"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="gerente@empresa.com"
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-md text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors" />
                
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-textMuted block">
                Contraseña
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-4 pr-10 py-2.5 bg-white border border-slate-300 rounded-md text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors [&::-ms-reveal]:hidden [&::-ms-clear]:hidden" />
                
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-textMain">
                  
                  {showPassword ? <EyeIcon className="w-5 h-5" /> : <EyeOffIcon className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="text-red-500 text-sm font-medium text-center">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary" />
                
                <span className="text-sm text-textMuted">Recordar sesión</span>
              </label>
              <a
                href="#"
                className="text-sm text-primary font-medium hover:underline">
                
                ¿Olvidó su contraseña?
              </a>
            </div>

            <button
              type="submit"
              disabled={loading}
              className={`w-full ${loading ? 'bg-slate-400' : 'bg-primary hover:bg-primary-hover'} text-white font-medium py-2.5 rounded-md transition-colors mt-4 shadow-sm`}>
              
              {loading ? 'Ingresando...' : 'Ingresar al Panel'}
            </button>
          </form>

          {/* SSO Divider */}
          <div className="flex items-center gap-3 my-5">
            <div className="flex-1 h-px bg-border" />
            <span className="text-xs text-textMuted">O continuá con</span>
            <div className="flex-1 h-px bg-border" />
          </div>

          {/* SSO Buttons */}
          <div className="flex gap-3">
            <a
              href="http://localhost:8000/auth/google"
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 border border-border rounded-lg text-sm text-textMain hover:bg-white/5 transition-all"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              Google
            </a>
            <a
              href="http://localhost:8000/auth/microsoft"
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 border border-border rounded-lg text-sm text-textMain hover:bg-white/5 transition-all"
            >
              <svg className="w-4 h-4" viewBox="0 0 23 23">
                <path fill="#f3f3f3" d="M0 0h23v23H0z"/>
                <path fill="#f35325" d="M1 1h10v10H1z"/>
                <path fill="#81bc06" d="M12 1h10v10H12z"/>
                <path fill="#05a6f0" d="M1 12h10v10H1z"/>
                <path fill="#ffba08" d="M12 12h10v10H12z"/>
              </svg>
              Microsoft
            </a>
          </div>

          <p className="text-center text-sm text-textMuted mt-6">
            ¿Necesita acceso?{' '}
            <Link
              to="/registro"
              className="text-primary font-medium hover:underline">
              Crear cuenta corporativa
            </Link>
          </p>
        </motion.div>
      </div>
    </div>);
}