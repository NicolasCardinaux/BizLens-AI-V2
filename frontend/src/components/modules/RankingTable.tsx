import React from 'react';
import { motion } from 'framer-motion';
import { TrophyIcon, MedalIcon, AwardIcon } from 'lucide-react';
import type { RankingConfig } from '../../types/modules';
import { fmtNum } from '../../types/modules';

interface RankingTableProps {
  ranking: RankingConfig;
  datos: Record<string, unknown>[];
  color?: string;
}

const RANK_ICONS = [
  <TrophyIcon className="w-4 h-4 text-amber-400" />,
  <MedalIcon  className="w-4 h-4 text-slate-400" />,
  <AwardIcon  className="w-4 h-4 text-amber-700 dark:text-amber-600" />,
];

export const RankingTable = React.memo(function RankingTable({ ranking, datos, color = '#6366f1' }: RankingTableProps) {
  const sorted = [...datos]
    .map(row => ({
      entidad: String(row[ranking.columna_entidad] ?? '—').trim(),
      valor: parseFloat(String(row[ranking.columna_valor] ?? '0')) || 0,
    }))
    .filter(r => r.entidad && r.entidad !== '—' && !isNaN(r.valor))
    .sort((a, b) => ranking.orden === 'desc' ? b.valor - a.valor : a.valor - b.valor)
    .slice(0, ranking.top_n || 5);

  if (!sorted.length) return null;

  const maxVal = sorted[0]?.valor || 1;

  return (
    <div className="bg-surface border border-border rounded-2xl p-5 shadow-sm">
      <div className="mb-4">
        <h3 className="font-semibold text-textMain text-sm">{ranking.titulo}</h3>
        {ranking.descripcion && (
          <p className="text-xs text-textMuted mt-1">{ranking.descripcion}</p>
        )}
      </div>
      <div className="space-y-3">
        {sorted.map((item, i) => {
          const pct = maxVal > 0 ? (item.valor / maxVal) * 100 : 0;
          return (
            <motion.div key={i}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.06 }}
              className="flex items-center gap-3"
            >
              <span className="w-7 flex items-center justify-center flex-shrink-0">
                {i < 3
                  ? RANK_ICONS[i]
                  : <span className="text-[10px] font-bold text-textMuted bg-slate-100 dark:bg-slate-800 rounded-full w-5 h-5 flex items-center justify-center">#{i + 1}</span>
                }
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium text-textMain truncate">{item.entidad}</span>
                  <span className="text-xs font-bold text-textMain ml-2 flex-shrink-0">{fmtNum(item.valor)}</span>
                </div>
                <div className="h-1.5 bg-border/50 rounded-full overflow-hidden">
                  <motion.div
                    className="h-full rounded-full"
                    style={{ backgroundColor: color }}
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ delay: i * 0.06 + 0.2, duration: 0.5 }}
                  />
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
});
