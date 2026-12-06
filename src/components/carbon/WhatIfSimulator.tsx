'use client';

import { useMemo, useState } from 'react';
import { Calculator, TrendingDown } from 'lucide-react';
import type { CarbonSummary } from '@/types/ecoroute';

export default function WhatIfSimulator({ summary }: { summary: CarbonSummary }) {
  const [participation, setParticipation] = useState(25);
  const [fuelPrice, setFuelPrice] = useState(6800);

  const result = useMemo(() => {
    const emissionReduction = Math.min(60, participation * 0.4);
    const baseline = summary.regularTruckEmissionKg || 100;
    const projectedEmission = baseline * (1 - emissionReduction / 100);
    const avoided = Math.max(0, baseline - projectedEmission);
    const savedFuel = avoided / 2.68;
    return { emissionReduction, projectedEmission, avoided, costSaving: savedFuel * fuelPrice };
  }, [fuelPrice, participation, summary.regularTruckEmissionKg]);

  return (
    <section className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm">
      <div className="flex items-start gap-2">
        <div className="rounded-lg bg-emerald-50 p-2 text-emerald-700"><Calculator className="h-4 w-4" /></div>
        <div>
          <h2 className="text-sm font-bold text-slate-900">What-if Carbon &amp; Cost Simulator</h2>
          <p className="text-xs text-slate-500">Simulasi partisipasi warga dan dampaknya terhadap emisi armada.</p>
        </div>
      </div>
      <div className="mt-4 space-y-3 text-xs">
        <label className="block">
          <span className="flex justify-between font-semibold text-slate-700"><span>Gang ikut memilah</span><span>{participation}%</span></span>
          <input className="mt-2 w-full accent-emerald-600" type="range" min="0" max="100" value={participation} onChange={(e) => setParticipation(Number(e.target.value))} />
        </label>
        <label className="block">
          <span className="font-semibold text-slate-700">Harga biosolar (Rp/L)</span>
          <input className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" type="number" min="0" value={fuelPrice} onChange={(e) => setFuelPrice(Number(e.target.value) || 0)} />
        </label>
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg bg-emerald-50 p-2"><p className="text-slate-500">Potensi turun</p><p className="font-bold text-emerald-800">{result.emissionReduction.toFixed(1)}%</p></div>
          <div className="rounded-lg bg-blue-50 p-2"><p className="text-slate-500">CO₂ dihindari</p><p className="font-bold text-blue-800">{result.avoided.toFixed(1)} kg</p></div>
          <div className="rounded-lg bg-amber-50 p-2"><p className="text-slate-500">Hemat biaya</p><p className="font-bold text-amber-800">Rp {Math.round(result.costSaving).toLocaleString('id-ID')}</p></div>
        </div>
        <p className="flex items-center gap-1.5 text-emerald-700"><TrendingDown className="h-3.5 w-3.5" /> Proyeksi emisi armada: {result.projectedEmission.toFixed(1)} kg CO₂</p>
      </div>
    </section>
  );
}
