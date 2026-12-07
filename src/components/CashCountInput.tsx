import React from 'react';
import { Banknote, Coins, RotateCcw, ArrowDownToLine } from 'lucide-react';
import { CashCountBreakdown, CashCountingMode } from '../types';
import { calculateBreakdownTotal, EMPTY_CASH_BREAKDOWN } from '../utils/paymentUtils';

interface CashCountInputProps {
  mode: CashCountingMode;
  onModeChange: (mode: CashCountingMode) => void;
  directAmount: number;
  onDirectAmountChange: (amount: number) => void;
  breakdown: CashCountBreakdown;
  onBreakdownChange: (breakdown: CashCountBreakdown) => void;
  label?: string;
  suggestedAmount?: number;
  suggestedLabel?: string;
}

const DENOMINATIONS: { key: keyof Omit<CashCountBreakdown, 'coinsTotal'>; value: number; label: string }[] = [
  { key: 'b10000', value: 10000, label: '10 000 F' },
  { key: 'b5000', value: 5000, label: '5 000 F' },
  { key: 'b2000', value: 2000, label: '2 000 F' },
  { key: 'b1000', value: 1000, label: '1 000 F' },
  { key: 'b500', value: 500, label: '500 F' },
];

export const CashCountInput: React.FC<CashCountInputProps> = ({
  mode,
  onModeChange,
  directAmount,
  onDirectAmountChange,
  breakdown,
  onBreakdownChange,
  label = 'Cash physique compté',
  suggestedAmount,
  suggestedLabel,
}) => {
  const breakdownTotal = calculateBreakdownTotal(breakdown);
  const effectiveTotal = mode === 'direct' ? Math.max(0, Math.round(directAmount || 0)) : breakdownTotal;

  const handleReset = () => {
    if (mode === 'direct') {
      onDirectAmountChange(0);
    } else {
      onBreakdownChange({ ...EMPTY_CASH_BREAKDOWN });
    }
  };

  const handleApplySuggestion = () => {
    if (typeof suggestedAmount !== 'number') return;
    const rounded = Math.max(0, Math.round(suggestedAmount));
    onModeChange('direct');
    onDirectAmountChange(rounded);
  };

  const handleUpdateQty = (key: keyof Omit<CashCountBreakdown, 'coinsTotal'>, raw: string) => {
    const qty = Math.max(0, parseInt(raw, 10) || 0);
    const next = { ...breakdown, [key]: qty };
    onBreakdownChange(next);
  };

  const handleUpdateCoins = (raw: string) => {
    const coins = Math.max(0, parseInt(raw, 10) || 0);
    onBreakdownChange({ ...breakdown, coinsTotal: coins });
  };

  return (
    <div className="space-y-3">
      {/* Header + Segmented Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
          {label}
        </span>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          <button
            type="button"
            onClick={() => onModeChange('direct')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'direct'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900 border border-transparent'
            }`}
          >
            Montant direct
          </button>
          <button
            type="button"
            onClick={() => onModeChange('denominations')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'denominations'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900 border border-transparent'
            }`}
          >
            Billetage détaillé
          </button>
        </div>
      </div>

      {/* Optional suggested carryover button */}
      {typeof suggestedAmount === 'number' && suggestedAmount > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <span className="text-xs text-slate-600">
            {suggestedLabel || 'Dernier solde clôturé'} :{' '}
            <strong className="font-mono tabular-nums text-slate-900">
              {Math.round(suggestedAmount).toLocaleString('fr-FR')} F
            </strong>
          </span>
          <button
            type="button"
            onClick={handleApplySuggestion}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            Reprendre
          </button>
        </div>
      )}

      {mode === 'direct' ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <label className="block text-xs font-medium text-slate-500 mb-1.5">
            Montant total en espèces dans le tiroir-caisse
          </label>
          <div className="relative flex items-center">
            <Banknote className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
            <input
              type="number"
              min={0}
              step={50}
              value={directAmount === 0 ? '' : directAmount}
              onChange={(e) => onDirectAmountChange(Math.max(0, Math.round(Number(e.target.value) || 0)))}
              placeholder="0"
              className="w-full pl-10 pr-16 py-3 bg-slate-50 border border-slate-200 rounded-lg font-mono text-lg font-bold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 focus:bg-white transition"
            />
            <span className="absolute right-3.5 text-xs font-semibold text-slate-500 font-mono">
              FCFA
            </span>
          </div>
          <div className="mt-2.5 flex items-center justify-between">
            <div className="flex flex-wrap gap-1.5">
              {[0, 10000, 25000, 50000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onDirectAmountChange(preset)}
                  className="px-2.5 py-1 text-[11px] font-mono tabular-nums font-medium rounded-md border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {preset === 0 ? '0 F' : `${preset.toLocaleString('fr-FR')} F`}
                </button>
              ))}
            </div>
            {directAmount > 0 && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Effacer
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="divide-y divide-slate-100">
            {DENOMINATIONS.map((denom) => {
              const qty = breakdown[denom.key] || 0;
              const subtotal = qty * denom.value;
              return (
                <div
                  key={denom.key}
                  className="grid grid-cols-12 items-center gap-2 px-3.5 py-2 hover:bg-slate-50/70 transition"
                >
                  <div className="col-span-4 flex items-center gap-2">
                    <Banknote className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="text-xs font-semibold font-mono tabular-nums text-slate-800">
                      {denom.label}
                    </span>
                  </div>
                  <div className="col-span-4 flex items-center justify-center gap-1">
                    <span className="text-[11px] text-slate-400">×</span>
                    <input
                      type="number"
                      min={0}
                      value={qty === 0 ? '' : qty}
                      onChange={(e) => handleUpdateQty(denom.key, e.target.value)}
                      placeholder="0"
                      className="w-20 px-2 py-1 text-center bg-slate-50 border border-slate-200 rounded-md font-mono text-xs font-semibold tabular-nums text-slate-900 focus:outline-none focus:border-slate-900 focus:bg-white"
                    />
                  </div>
                  <div className="col-span-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                    {subtotal.toLocaleString('fr-FR')} F
                  </div>
                </div>
              );
            })}

            {/* Pièces de monnaie */}
            <div className="grid grid-cols-12 items-center gap-2 px-3.5 py-2 bg-slate-50/50">
              <div className="col-span-4 flex items-center gap-2">
                <Coins className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span className="text-xs font-semibold text-slate-700">Pièces</span>
              </div>
              <div className="col-span-4 flex items-center justify-center">
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={breakdown.coinsTotal === 0 ? '' : breakdown.coinsTotal}
                  onChange={(e) => handleUpdateCoins(e.target.value)}
                  placeholder="0"
                  className="w-24 px-2 py-1 text-center bg-white border border-slate-200 rounded-md font-mono text-xs font-semibold tabular-nums text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>
              <div className="col-span-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                {(breakdown.coinsTotal || 0).toLocaleString('fr-FR')} F
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-900 text-white">
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-slate-300">Total billetage</span>
              {breakdownTotal > 0 && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Effacer
                </button>
              )}
            </div>
            <span className="font-mono text-sm font-bold tabular-nums">
              {effectiveTotal.toLocaleString('fr-FR')} FCFA
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
