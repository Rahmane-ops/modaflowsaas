import React, { useState, useEffect } from 'react';
import { X, LockOpen, Store, Calendar, User as UserIcon, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { CashCountBreakdown, CashCountingMode, CashRegisterSession } from '../types';
import { calculateBreakdownTotal, EMPTY_CASH_BREAKDOWN } from '../utils/paymentUtils';
import { CashCountInput } from './CashCountInput';

interface OpenCashSessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpened?: (session: CashRegisterSession) => void;
}

export const OpenCashSessionModal: React.FC<OpenCashSessionModalProps> = ({
  isOpen,
  onClose,
  onOpened,
}) => {
  const { currentBoutique, currentUser, cashRegisterClosings, openCashSession } = useStore();

  const lastClosing = cashRegisterClosings.length > 0 ? cashRegisterClosings[0] : null;
  const suggestedCarryover = lastClosing ? Math.max(0, Math.round(lastClosing.actualCashTotal || 0)) : undefined;

  const [mode, setMode] = useState<CashCountingMode>('direct');
  const [directAmount, setDirectAmount] = useState<number>(0);
  const [breakdown, setBreakdown] = useState<CashCountBreakdown>({ ...EMPTY_CASH_BREAKDOWN });
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      setMode('direct');
      setDirectAmount(suggestedCarryover ?? 0);
      setBreakdown({ ...EMPTY_CASH_BREAKDOWN });
      setNotes('');
      setErrorMsg('');
      setIsSubmitting(false);
    }
  }, [isOpen, suggestedCarryover]);

  if (!isOpen) return null;

  const effectiveAmount =
    mode === 'direct' ? Math.max(0, Math.round(directAmount || 0)) : calculateBreakdownTotal(breakdown);

  const todayDisplay = new Date().toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsSubmitting(true);
    try {
      const session = await openCashSession({
        openingCashFund: effectiveAmount,
        openingInputMode: mode,
        openingCountBreakdown: mode === 'denominations' ? breakdown : undefined,
        openingNotes: notes.trim() || undefined,
      });
      if (onOpened) onOpened(session);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || "Impossible d'ouvrir la session de caisse.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
              <LockOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Ouverture de caisse</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Saisissez le fond de caisse en espèces pour démarrer les ventes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {/* Context metadata row (clean dot-separated flat bar) */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
              <Store className="w-3.5 h-3.5 text-slate-400" />
              {currentBoutique?.name || 'Boutique active'}
            </span>
            <span className="text-slate-300">·</span>
            <span className="inline-flex items-center gap-1.5 capitalize">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              {todayDisplay}
            </span>
            <span className="text-slate-300">·</span>
            <span className="inline-flex items-center gap-1.5">
              <UserIcon className="w-3.5 h-3.5 text-slate-400" />
              {currentUser?.name || 'Opérateur'}
            </span>
          </div>

          <CashCountInput
            mode={mode}
            onModeChange={setMode}
            directAmount={directAmount}
            onDirectAmountChange={setDirectAmount}
            breakdown={breakdown}
            onBreakdownChange={setBreakdown}
            label="Fond de caisse initial (espèces)"
            suggestedAmount={suggestedCarryover}
            suggestedLabel={
              lastClosing ? `Report de ${lastClosing.closingNumber} (${lastClosing.date})` : undefined
            }
          />

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Observation d'ouverture <span className="font-normal text-slate-400">(facultatif)</span>
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex : Monnaie préparée pour la journée, remise coffre..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:bg-white transition resize-none"
            />
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <div>
              <p className="text-[11px] text-slate-500">Fond initial enregistré</p>
              <p className="font-mono text-base font-bold tabular-nums text-slate-900">
                {effectiveAmount.toLocaleString('fr-FR')} FCFA
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                {isSubmitting ? 'Ouverture...' : 'Ouvrir la caisse'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
