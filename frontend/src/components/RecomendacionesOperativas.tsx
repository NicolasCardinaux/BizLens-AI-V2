import React from 'react';
import { MessageSquareTextIcon, TrendingUpIcon, FileSearchIcon, SettingsIcon, SparklesIcon } from 'lucide-react';
import { motion } from 'framer-motion';

interface RecomendacionesOperativasProps {
  onChatTrigger?: (topic: string) => void;
  activeTable?: string;
}

export function RecomendacionesOperativas({ onChatTrigger, activeTable }: RecomendacionesOperativasProps) {
  // Conversational prompts
  const cards = [
    {
      title: 'Analizar tendencias de datos',
      desc: 'Pídele a BizLens AI que analice esta tabla y encuentre patrones, anomalías o tendencias de los últimos 30 días.',
      icon: TrendingUpIcon,
      color: 'text-indigo-400',
      bg: 'bg-indigo-400/10',
      prompt: 'Analiza los datos de la tabla actual y encuentra patrones o anomalías de los últimos 30 días.'
    },
    {
      title: 'Generar un reporte ejecutivo',
      desc: 'BizLens AI puede leer todos estos registros y armar un resumen gerencial con los KPIs más importantes.',
      icon: FileSearchIcon,
      color: 'text-emerald-400',
      bg: 'bg-emerald-400/10',
      prompt: 'Genera un reporte ejecutivo resumiendo los KPIs más importantes de la tabla que estoy viendo.'
    },
    {
      title: 'Consultar dudas específicas',
      desc: '¿No entiendes un dato? Selecciona un registro y pregúntale al chat qué significa cada campo o cómo interpretarlo.',
      icon: MessageSquareTextIcon,
      color: 'text-fuchsia-400',
      bg: 'bg-fuchsia-400/10',
      prompt: 'Explícame cómo interpretar los datos de esta tabla y qué significa cada columna principal.'
    },
    {
      title: 'Optimización de procesos',
      desc: 'Basado en los datos de ' + (activeTable || 'esta tabla') + ', pregúntale a la IA cómo podrías reducir costos o mejorar tiempos.',
      icon: SettingsIcon,
      color: 'text-amber-400',
      bg: 'bg-amber-400/10',
      prompt: 'Basado en los datos actuales, ¿qué me recomiendas para optimizar el proceso, reducir costos o mejorar tiempos?'
    }
  ];

  return (
    <div className="mt-8 mb-4">
      <h2 className="text-sm font-bold text-slate-300 mb-4 flex items-center gap-2">
        <SparklesIcon className="w-4 h-4 text-primary" /> Conversar con BizLens AI sobre estos datos
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {cards.map((card, idx) => (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.1 }}
            key={idx}
            onClick={() => {
              const contextualizedPrompt = activeTable 
                ? `${card.prompt} (Contexto actual: viendo la tabla ${activeTable})`
                : card.prompt;
                
              if (onChatTrigger) {
                onChatTrigger(contextualizedPrompt);
              } else {
                window.dispatchEvent(new CustomEvent('open-chat', { detail: { message: contextualizedPrompt, forceNew: true } }));
              }
            }}
            className="p-5 rounded-2xl bg-white/5 dark:bg-[#0F1523] border border-slate-200 dark:border-slate-800 hover:border-primary/50 transition-all cursor-pointer group flex gap-4"
          >
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${card.bg} ${card.color} group-hover:scale-110 transition-transform`}>
              <card.icon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-700 dark:text-slate-100 mb-1.5 group-hover:text-primary transition-colors">{card.title}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{card.desc}</p>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
