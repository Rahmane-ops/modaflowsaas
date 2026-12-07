import React, { useEffect, useState } from 'react';
import { Banknote, Smartphone, CheckCircle2, AlertCircle, Layers } from 'lucide-react';
import { OrderPaymentMethod, PaymentMethod, PaymentSplit } from '../types';
import { normalizePaymentSplits, resolveOrderPaymentMethod } from '../utils/paymentUtils';

export interface SplitPaymentValue {
  paymentMethod: OrderPaymentMethod;
  payments: PaymentSplit[];
  isValid: boolean;
  totalEntered: number;
  remaining: number;
}

interface SplitPaymentSelectorProps {
  totalAmount: number;
  initialMethod?: OrderPaymentMethod;
  initialPayments?: PaymentSplit[];
  onChange: (value: SplitPaymentValue) => void;
  disabled?: boolean;
  compact?: boolean;
  label?: string;
}

const METHODS: {
  id: PaymentMethod;
  label: string;
  shortLabel: string;
  accentActive: string;
  iconColor: string;
  icon: 'banknote' | 'smartphone';
}[] = [
  {
    id: 'wave',
    label: 'Wave',
    shortLabel: 'Wave',
    accentActive: 'border-sky-600 bg-sky-50 text-sky-900',
    iconColor: 'text-sky-600',
    icon: 'smartphone',
  },
  {
    id: 'orange_money',
    label: 'Orange Money',
    shortLabel: 'Orange Money',
    accentActive: 'border-orange-600 bg-orange-50 text-orange-900',
    iconColor: 'text-orange-600',
    icon: 'smartphone',
  },
  {
    id: 'cash',
    label: 'Espèces',
    shortLabel: 'Espèces (Cash)',
    accentActive: 'border-emerald-600 bg-emerald-50 text-emerald-900',
    iconColor: 'text-emerald-600',
    icon: 'banknote',
  },
];

export const SplitPaymentSelector: React.FC<SplitPaymentSelectorProps> = ({
  totalAmount,
  initialMethod = 'wave',
  initialPayments,
  onChange,
  disabled = false,
  compact = false,
  label = 'Mode de règlement',
}) => {
  const safeTotal = Math.max(0, Math.round(Number(totalAmount) || 0));

  const initIsMixte =
    initialMethod === 'mixte' ||
    (initialPayments ? normalizePaymentSplits(initialPayments).length > 1 : false);

  const [isMixte, setIsMixte] = useState<boolean>(initIsMixte);
  const [singleMethod, setSingleMethod] = useState<PaymentMethod>(() => {
    if (initialMethod && initialMethod !== 'mixte') return initialMethod;
    if (initialPayments && initialPayments.length > 0) return initialPayments[0].method;
    return 'wave';
  });
  const [amounts, setAmounts] = useState<Record<PaymentMethod, number>>(() => {
    const base: Record<PaymentMethod, number> = { cash: 0, wave: 0, orange_money: 0 };
    if (initialPayments && initialPayments.length > 0) {
      for (const p of normalizePaymentSplits(initialPayments)) {
        base[p.method] = p.amount;
      }
    } else if (safeTotal > 0) {
      const m: PaymentMethod = initialMethod !== 'mixte' ? initialMethod : 'cash';
      base[m] = safeTotal;
    }
    return base;
  });

  // Notify parent whenever totalAmount, mode, singleMethod, or split amounts change
  useEffect(() => {
    if (!isMixte) {
      const legs: PaymentSplit[] = safeTotal > 0 ? [{ method: singleMethod, amount: safeTotal }] : [];
      onChange({
        paymentMethod: singleMethod,
        payments: legs,
        isValid: true,
        totalEntered: safeTotal,
        remaining: 0,
      });
      return;
    }

    const rawSplits: PaymentSplit[] = [
      { method: 'cash', amount: amounts.cash },
      { method: 'wave', amount: amounts.wave },
      { method: 'orange_money', amount: amounts.orange_money },
    ];
    const clean = normalizePaymentSplits(rawSplits);
    const totalEntered = clean.reduce((sum, s) => sum + s.amount, 0);
    const remaining = safeTotal - totalEntered;
    const isValid = safeTotal === 0 ? true : remaining === 0 && clean.length > 0;
    const resolvedMethod = resolveOrderPaymentMethod(clean, singleMethod);

    onChange({
      paymentMethod: resolvedMethod,
      payments: clean,
      isValid,
      totalEntered,
      remaining,
    });
  }, [isMixte, singleMethod, amounts.cash, amounts.wave, amounts.orange_money, safeTotal]);

  const handleToggleMode = (nextMixte: boolean) => {
    if (disabled || nextMixte === isMixte) return;
    if (nextMixte) {
      // Seed the currently selected single method with 0 or keep existing sum if valid
      const currentSum = amounts.cash + amounts.wave + amounts.orange_money;
      if (currentSum === 0 && safeTotal > 0) {
        setAmounts({
          cash: singleMethod === 'cash' ? safeTotal : 0,
          wave: singleMethod === 'wave' ? safeTotal : 0,
          orange_money: singleMethod === 'orange_money' ? safeTotal : 0,
        });
      }
    } else {
      // Pick the largest non-zero leg as single method
      const entries = (Object.entries(amounts) as [PaymentMethod, number][]).filter(([, v]) => v > 0);
      if (entries.length > 0) {
        entries.sort((a, b) => b[1] - a[1]);
        setSingleMethod(entries[0][0]);
      }
    }
    setIsMixte(nextMixte);
  };

  const handleFillRemaining = (method: PaymentMethod) => {
    if (disabled) return;
    const othersSum = (Object.keys(amounts) as PaymentMethod[])
      .filter((k) => k !== method)
      .reduce((acc, k) => acc + (amounts[k] || 0), 0);
    const nextVal = Math.max(0, safeTotal - othersSum);
    setAmounts((prev) => ({ ...prev, [method]: nextVal }));
  };

  const totalEntered = (amounts.cash || 0) + (amounts.wave || 0) + (amounts.orange_money || 0);
  const remaining = safeTotal - totalEntered;
  const progressPct = safeTotal > 0 ? Math.min(100, Math.round((totalEntered / safeTotal) * 100)) : 100;
  const progressWidthClass =
    progressPct >= 100
      ? 'w-full'
      : progressPct >= 90
      ? 'w-11/12'
      : progressPct >= 75
      ? 'w-3/4'
      : progressPct >= 66
      ? 'w-2/3'
      : progressPct >= 50
      ? 'w-1/2'
      : progressPct >= 33
      ? 'w-1/3'
      : progressPct >= 25
      ? 'w-1/4'
      : progressPct >= 10
      ? 'w-1/12'
      : progressPct > 0
      ? 'w-1.5'
      : 'w-0';

  return (
    <div className="space-y-2.5">
      {/* Header + Segmented switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">{label}</span>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleToggleMode(false)}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
              !isMixte
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900 border border-transparent'
            }`}
          >
            Paiement simple
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleToggleMode(true)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
              isMixte
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900 border border-transparent'
            }`}
          >
            <Layers className="w-3 h-3" />
            Paiement mixte
          </button>
        </div>
      </div>

      {!isMixte ? (
        <div className="grid grid-cols-3 gap-2">
          {METHODS.map((m) => {
            const active = singleMethod === m.id;
            return (
              <button
                key={m.id}
                type="button"
                disabled={disabled}
                onClick={() => setSingleMethod(m.id)}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl border transition cursor-pointer disabled:opacity-50 ${
                  compact ? 'py-2 px-2' : 'py-2.5 px-3'
                } ${
                  active
                    ? `${m.accentActive} font-semibold`
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {m.icon === 'banknote' ? (
                  <Banknote className={`w-4 h-4 ${active ? m.iconColor : 'text-slate-400'}`} />
                ) : (
                  <Smartphone className={`w-4 h-4 ${active ? m.iconColor : 'text-slate-400'}`} />
                )}
                <span className="text-xs whitespace-nowrap">{m.label}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
          {/* 3 rows: Cash, Wave, Orange Money */}
          {([
            { id: 'cash' as PaymentMethod, label: 'Espèces (Cash)', color: 'text-emerald-600', icon: 'banknote' },
            { id: 'wave' as PaymentMethod, label: 'Wave', color: 'text-sky-600', icon: 'smartphone' },
            { id: 'orange_money' as PaymentMethod, label: 'Orange Money', color: 'text-orange-600', icon: 'smartphone' },
          ]).map((row) => {
            const val = amounts[row.id] || 0;
            const othersSum = totalEntered - val;
            const suggestedRest = Math.max(0, safeTotal - othersSum);
            const canFill = !disabled && suggestedRest !== val && suggestedRest > 0;
            return (
              <div
                key={row.id}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
              >
                <div className="flex items-center gap-2 min-w-[116px]">
                  {row.icon === 'banknote' ? (
                    <Banknote className={`w-4 h-4 shrink-0 ${row.color}`} />
                  ) : (
                    <Smartphone className={`w-4 h-4 shrink-0 ${row.color}`} />
                  )}
                  <span className="text-xs font-semibold text-slate-800 whitespace-nowrap">
                    {row.label}
                  </span>
                </div>

                <div className="relative flex-1">
                  <input
                    type="number"
                    min={0}
                    step={100}
                    disabled={disabled}
                    value={val === 0 ? '' : val}
                    onChange={(e) => {
                      const next = Math.max(0, Math.round(Number(e.target.value) || 0));
                      setAmounts((prev) => ({ ...prev, [row.id]: next }));
                    }}
                    placeholder="0"
                    className="w-full pl-2.5 pr-8 py-1.5 text-right bg-slate-50 border border-slate-200 rounded-md font-mono text-xs font-bold tabular-nums text-slate-900 focus:outline-none focus:border-slate-900 focus:bg-white disabled:opacity-50"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono font-semibold text-slate-400">
                    F
                  </span>
                </div>

                <button
                  type="button"
                  disabled={!canFill}
                  onClick={() => handleFillRemaining(row.id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border transition whitespace-nowrap shrink-0 ${
                    canFill
                      ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 cursor-pointer'
                      : 'border-transparent text-slate-300 cursor-default'
                  }`}
                >
                  Solde
                </button>
              </div>
            );
          })}

          {/* Allocation progress bar & live verification */}
          <div className="pt-1 space-y-1.5">
            <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${progressWidthClass} ${
                  remaining === 0
                    ? 'bg-emerald-600'
                    : remaining < 0
                    ? 'bg-rose-600'
                    : 'bg-amber-500'
                }`}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">
                Total saisi :{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {totalEntered.toLocaleString('fr-FR')} F
                </strong>{' '}
                <span className="text-slate-400 font-mono tabular-nums">
                  / {safeTotal.toLocaleString('fr-FR')} F
                </span>
              </span>

              {remaining === 0 && (safeTotal === 0 || totalEntered > 0) ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 whitespace-nowrap">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Répartition équilibrée
                </span>
              ) : remaining > 0 ? (
                <span className="inline-flex items-center gap-1 font-semibold text-amber-700 font-mono tabular-nums whitespace-nowrap">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  Reste : {remaining.toLocaleString('fr-FR')} F
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-rose-700 font-mono tabular-nums whitespace-nowrap">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  Trop-perçu : +{Math.abs(remaining).toLocaleString('fr-FR')} F
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
