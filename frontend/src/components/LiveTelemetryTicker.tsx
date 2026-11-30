import React, { useState, useEffect } from 'react';
import { Play, Pause, Radio, Zap } from 'lucide-react';

interface MetricTickerItem {
  service: string;
  p99: number;
  errorRate: number;
  status: 'nominal' | 'alert' | 'warning';
}

export const LiveTelemetryTicker: React.FC = () => {
  const [isRunning, setIsRunning] = useState(true);
  const [tickerIndex, setTickerIndex] = useState(0);

  const [metrics, setMetrics] = useState<MetricTickerItem[]>([
    { service: 'payments-service', p99: 3820, errorRate: 18.5, status: 'alert' },
    { service: 'auth-service', p99: 145, errorRate: 0.12, status: 'warning' },
    { service: 'order-processing', p99: 840, errorRate: 2.8, status: 'warning' },
    { service: 'notification-service', p99: 68, errorRate: 0.04, status: 'nominal' },
    { service: 'inventory-mesh', p99: 112, errorRate: 0.08, status: 'nominal' },
    { service: 'cloud-iam-gateway', p99: 92, errorRate: 0.15, status: 'warning' },
  ]);

  useEffect(() => {
    if (!isRunning) return;

    const interval = setInterval(() => {
      setTickerIndex((prev) => (prev + 1) % metrics.length);
      // Subtle organic jitter on values to simulate live socket streaming
      setMetrics((prev) =>
        prev.map((item) => {
          if (item.status === 'nominal') {
            return {
              ...item,
              p99: Math.max(40, item.p99 + Math.floor((Math.random() - 0.5) * 6)),
              errorRate: Math.max(0.01, +(item.errorRate + (Math.random() - 0.5) * 0.02).toFixed(2))
            };
          }
          return item;
        })
      );
    }, 3200);

    return () => clearInterval(interval);
  }, [isRunning, metrics.length]);

  return (
    <div className="h-9 px-6 bg-space-950/80 backdrop-blur-md border-b border-white/10 flex items-center justify-between text-xs font-mono text-slate-300">
      <div className="flex items-center gap-3 overflow-hidden">
        <div className="flex items-center gap-1.5 text-cyan-400 font-semibold flex-shrink-0">
          <span className="relative flex h-2 w-2">
            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${isRunning ? 'bg-cyan-400' : 'bg-slate-500'} opacity-75`}></span>
            <span className={`relative inline-flex rounded-full h-2 w-2 ${isRunning ? 'bg-cyan-400' : 'bg-slate-500'}`}></span>
          </span>
          <span className="text-[11px] tracking-wider uppercase">Live Telemetry</span>
        </div>

        <div className="h-3 w-px bg-white/15" />

        <div className="flex items-center gap-4 animate-fade-in truncate">
          {metrics.map((m, idx) => (
            <div
              key={m.service}
              className={`flex items-center gap-2 px-2.5 py-0.5 rounded-full text-[11px] transition-all duration-300 ${
                idx === tickerIndex ? 'bg-white/10 ring-1 ring-cyan-500/50' : 'opacity-70 hover:opacity-100'
              }`}
            >
              <span className="text-slate-400">{m.service}:</span>
              <span className={`font-bold ${
                m.status === 'alert' ? 'text-rose-400' :
                m.status === 'warning' ? 'text-amber-400' :
                'text-emerald-400'
              }`}>
                {m.p99}ms p99
              </span>
              <span className="text-slate-500">•</span>
              <span className={m.errorRate > 5 ? 'text-rose-400' : 'text-slate-300'}>
                {m.errorRate}% err
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 flex-shrink-0 pl-3">
        <button
          onClick={() => setIsRunning(!isRunning)}
          className="p-1 text-slate-400 hover:text-cyan-400 rounded transition"
          title={isRunning ? 'Pause Telemetry Ticker' : 'Resume Telemetry Ticker'}
        >
          {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <span className="text-[10px] text-slate-500">60 Hz Sync</span>
      </div>
    </div>
  );
};
