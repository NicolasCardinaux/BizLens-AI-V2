import React from 'react';
import {
  LineChart, Line, ResponsiveContainer, Tooltip
} from 'recharts';

interface SparklineProps {
  data: Array<{ fecha: string; valor: number }>;
  color?: string;
  height?: number;
  showTooltip?: boolean;
}

const CustomTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-surface border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 shadow-lg text-xs font-semibold text-textMain">
        {payload[0].payload.fecha}: {Number(payload[0].value).toLocaleString('es-AR')}
      </div>
    );
  }
  return null;
};

export function SparklineWidget({
  data,
  color = '#6366f1',
  height = 44,
  showTooltip = true,
}: SparklineProps) {
  if (!data || data.length < 2) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center opacity-30"
      >
        <div className="w-full border-b border-dashed border-current" />
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 4, right: 2, left: 2, bottom: 4 }}>
        {showTooltip && <Tooltip content={<CustomTooltip />} />}
        <Line
          type="monotone"
          dataKey="valor"
          stroke={color}
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 3, fill: color, strokeWidth: 0 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
