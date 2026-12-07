import React, { useEffect, useState } from 'react';
import {
  X,
  Receipt,
  CheckCircle2,
  AlertTriangle,
  FileDown,
  Smartphone,
  Banknote,
  Lock,
  LockOpen,
  AlertCircle,
  Store,
  Clock,
  User as UserIcon,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  CashCountBreakdown,
  CashCountingMode,
  CashRegisterClosing,
} from '../types';
import { downloadCashRegisterClosingPDF } from '../services/pdfService';
import { calculateBreakdownTotal, EMPTY_CASH_BREAKDOWN } from '../utils/paymentUtils';
import { CashCountInput } from './CashCountInput';

interface CashRegisterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onClosingSuccess?: (closing: CashRegisterClosing) => void;
  onRequestOpenCashRegister?: () => void;
}

export const CashRegisterModal: React.FC<CashRegisterModalProps> = ({
  isOpen,
  onClose,
  onClosingSuccess,
  onRequestOpenCashRegister,
}) => {
  const {
    currentBoutique,
    activeCashSession,
    activeSessionSummary,
    closeCashSession,
  } = useStore();

  const [mode, setMode] = useState<CashCountingMode>('direct');
  const [directAmount, setDirectAmount] = useState<number>(0);
  const [breakdown, setBreakdown] = useState<CashCountBreakdown>({ ...EMPTY_CASH_BREAKDOWN });
  const [waveConfirmed, setWaveConfirmed] = useState<boolean>(false);
  const [orangeMoneyConfirmed, setOrangeMoneyConfirmed] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [completedClosing, setCompletedClosing] = useState<CashRegisterClosing | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMode('direct');
      setDirectAmount(0);
      setBreakdown({ ...EMPTY_CASH_BREAKDOWN });
      setWaveConfirmed(activeSessionSummary.waveSales === 0 && activeSessionSummary.waveExpenses === 0);
      setOrangeMoneyConfirmed(
        activeSessionSummary.orangeMoneySales === 0 && activeSessionSummary.orangeMoneyExpenses === 0
      );
      setNotes('');
      setErrorMsg('');
      setIsSubmitting(false);
      setCompletedClosing(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Success confirmation state right after closing
  if (completedClosing) {
    const isBalanced = completedClosing.status === 'equilibre';
    const isSurplus = completedClosing.status === 'excedent';
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Caisse clôturée — {completedClosing.closingNumber}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                La session {completedClosing.sessionNumber || ''} est fermée et archivée dans le journal des clôtures Z.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2 text-left">
              <div className="flex justify-between">
                <span className="text-slate-600">Cash attendu en caisse</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {(
                    completedClosing.expectedCashTotal ??
                    (completedClosing.openingCashFund || 0) + completedClosing.theoreticalCash
                  ).toLocaleString('fr-FR')}{' '}
                  F
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Cash physique compté</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {completedClosing.actualCashTotal.toLocaleString('fr-FR')} F
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-between items-center">
                <span className="font-semibold text-slate-700">Écart constaté</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    isBalanced
                      ? 'text-emerald-700'
                      : isSurplus
                      ? 'text-amber-700'
                      : 'text-rose-700'
                  }`}
                >
                  {isBalanced
                    ? '0 F (Conforme)'
                    : isSurplus
                    ? `+${completedClosing.cashDifference.toLocaleString('fr-FR')} F (Excédent)`
                    : `${completedClosing.cashDifference.toLocaleString('fr-FR')} F (Manquant)`}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => downloadCashRegisterClosingPDF(completedClosing, currentBoutique)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition cursor-pointer whitespace-nowrap"
              >
                <FileDown className="w-4 h-4 text-slate-600" />
                Télécharger Ticket Z
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
              >
                Terminer
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // If no open cash register session exists
  if (!activeCashSession) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <h2 className="text-base font-bold text-slate-900">Fermeture de caisse</h2>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">Aucune caisse ouverte</p>
              <p className="text-xs text-slate-500 mt-1">
                Ouvrez d'abord une session de caisse pour enregistrer vos ventes et effectuer le contrôle de fin de journée.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Fermer
              </button>
              {onRequestOpenCashRegister && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequestOpenCashRegister();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <LockOpen className="w-4 h-4" />
                  Ouvrir la caisse
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const actualCashTotal =
    mode === 'direct' ? Math.max(0, Math.round(directAmount || 0)) : calculateBreakdownTotal(breakdown);
  const expectedCash = Math.round(activeSessionSummary.expectedCash);
  const cashDifference = actualCashTotal - expectedCash;
  const hasDiscrepancy = cashDifference !== 0;
  const isSurplus = cashDifference > 0;
  const trimmedNotes = notes.trim();
  const missingJustification = hasDiscrepancy && trimmedNotes.length === 0;

  const handleConfirmClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (missingJustification) {
      setErrorMsg(
        `Une justification est obligatoire pour valider un ${
          isSurplus ? 'excédent' : 'manquant'
        } de caisse (${isSurplus ? '+' : ''}${cashDifference.toLocaleString('fr-FR')} F).`
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const closing = await closeCashSession({
        countingMode: mode,
        countedCash: mode === 'denominations' ? breakdown : { ...EMPTY_CASH_BREAKDOWN },
        actualCashTotal,
        waveConfirmed,
        orangeMoneyConfirmed,
        notes: trimmedNotes || undefined,
      });

      try {
        downloadCashRegisterClosingPDF(closing, currentBoutique);
      } catch (pdfErr) {
        console.warn('Notice téléchargement PDF Ticket Z:', pdfErr);
      }

      setCompletedClosing(closing);
      if (onClosingSuccess) {
        onClosingSuccess(closing);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Impossible de clôturer la session de caisse.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6">
      <div className="w-full max-w-4xl rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  Fermeture de caisse (Ticket Z)
                </h2>
                <span className="font-mono text-xs font-semibold text-slate-500">
                  {activeCashSession.sessionNumber}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                <span className="inline-flex items-center gap-1">
                  <Store className="w-3 h-3" />
                  {currentBoutique?.name}
                </span>
                <span className="text-slate-300">·</span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <Clock className="w-3 h-3" />
                  Ouverte le {activeCashSession.openedAt}
                </span>
                <span className="text-slate-300">·</span>
                <span className="inline-flex items-center gap-1">
                  <UserIcon className="w-3 h-3" />
                  {activeCashSession.openedByUserName}
                </span>
              </div>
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

        {/* Scrollable Two-Column Reconciliation Body */}
        <form
          id="close-cash-session-form"
          onSubmit={handleConfirmClosing}
          className="overflow-y-auto px-6 py-5 flex-1 space-y-5"
        >
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* LEFT COLUMN: System Theoretical Figures */}
            <div className="lg:col-span-5 space-y-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2.5">
                  1. Cash enregistré sur l'application
                </h3>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Fond de caisse d'ouverture</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      {activeSessionSummary.openingCashFund.toLocaleString('fr-FR')} F
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">+ Ventes encaissées en espèces</span>
                    <span className="font-mono font-semibold tabular-nums text-emerald-700">
                      +{activeSessionSummary.cashSales.toLocaleString('fr-FR')} F
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">− Dépenses payées en espèces</span>
                    <span className="font-mono font-semibold tabular-nums text-rose-700">
                      −{activeSessionSummary.cashExpenses.toLocaleString('fr-FR')} F
                    </span>
                  </div>
                  {activeSessionSummary.cashRefunds > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">− Remboursements espèces</span>
                      <span className="font-mono font-semibold tabular-nums text-rose-700">
                        −{activeSessionSummary.cashRefunds.toLocaleString('fr-FR')} F
                      </span>
                    </div>
                  )}

                  <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between">
                    <span className="font-bold text-slate-900">Cash attendu en caisse</span>
                    <span className="font-mono text-base font-bold tabular-nums text-slate-900">
                      {expectedCash.toLocaleString('fr-FR')} FCFA
                    </span>
                  </div>
                </div>
              </div>

              {/* Mobile Money Session Verification */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2.5">
                  2. Contrôle Mobile Money ({activeSessionSummary.ordersCount} vente
                  {activeSessionSummary.ordersCount > 1 ? 's' : ''})
                </h3>
                <div className="space-y-2">
                  {/* Wave */}
                  <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 cursor-pointer hover:bg-slate-50 transition">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={waveConfirmed}
                        onChange={(e) => setWaveConfirmed(e.target.checked)}
                        className="w-4 h-4 rounded accent-sky-600 cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                          <Smartphone className="w-3.5 h-3.5 text-sky-600" />
                          <span>Wave vérifié</span>
                        </div>
                        {activeSessionSummary.waveExpenses > 0 && (
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                            Dépenses : −{activeSessionSummary.waveExpenses.toLocaleString('fr-FR')} F
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold tabular-nums text-slate-900 whitespace-nowrap">
                      {activeSessionSummary.waveSales.toLocaleString('fr-FR')} F
                    </span>
                  </label>

                  {/* Orange Money */}
                  <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 cursor-pointer hover:bg-slate-50 transition">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={orangeMoneyConfirmed}
                        onChange={(e) => setOrangeMoneyConfirmed(e.target.checked)}
                        className="w-4 h-4 rounded accent-orange-600 cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                          <Smartphone className="w-3.5 h-3.5 text-orange-600" />
                          <span>Orange Money vérifié</span>
                        </div>
                        {activeSessionSummary.orangeMoneyExpenses > 0 && (
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                            Dépenses : −{activeSessionSummary.orangeMoneyExpenses.toLocaleString('fr-FR')} F
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold tabular-nums text-slate-900 whitespace-nowrap">
                      {activeSessionSummary.orangeMoneySales.toLocaleString('fr-FR')} F
                    </span>
                  </label>
                </div>

                <div className="mt-2.5 flex items-center justify-between px-3.5 py-2 rounded-lg bg-slate-100 text-xs">
                  <span className="text-slate-600 font-medium">Total ventes session (tous modes)</span>
                  <span className="font-mono font-bold tabular-nums text-slate-900">
                    {activeSessionSummary.totalSales.toLocaleString('fr-FR')} F
                  </span>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Physical Cash Count + Live Comparison + Mandatory Justification */}
            <div className="lg:col-span-7 space-y-4">
              <CashCountInput
                mode={mode}
                onModeChange={setMode}
                directAmount={directAmount}
                onDirectAmountChange={setDirectAmount}
                breakdown={breakdown}
                onBreakdownChange={setBreakdown}
                label="3. Comptage du cash disponible"
              />

              {/* Live Discrepancy Verification Panel */}
              <div
                className={`rounded-xl border p-4 space-y-2.5 ${
                  !hasDiscrepancy
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : isSurplus
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-rose-200 bg-rose-50 text-rose-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {!hasDiscrepancy ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    ) : (
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 ${
                          isSurplus ? 'text-amber-700' : 'text-rose-700'
                        }`}
                      />
                    )}
                    <span className="text-xs font-bold">
                      {!hasDiscrepancy
                        ? 'Conforme — Cash équivalent à l’application'
                        : isSurplus
                        ? 'Écart constaté : Excédent de caisse'
                        : 'Écart constaté : Manquant de caisse'}
                    </span>
                  </div>
                  <span className="font-mono text-sm font-bold tabular-nums whitespace-nowrap">
                    {!hasDiscrepancy
                      ? '0 FCFA'
                      : isSurplus
                      ? `+${cashDifference.toLocaleString('fr-FR')} FCFA`
                      : `${cashDifference.toLocaleString('fr-FR')} FCFA`}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-black/10 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="opacity-80">Attendu appli :</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {expectedCash.toLocaleString('fr-FR')} F
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="opacity-80">Compté tiroir :</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {actualCashTotal.toLocaleString('fr-FR')} F
                    </span>
                  </div>
                </div>
              </div>

              {/* Mandatory Justification if ANY discrepancy (surplus OR shortage) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    {hasDiscrepancy
                      ? 'Justification de l’écart'
                      : 'Notes de clôture'}
                    {hasDiscrepancy ? (
                      <span className="text-rose-600 ml-1">* obligatoire</span>
                    ) : (
                      <span className="font-normal text-slate-400 ml-1">(facultatif)</span>
                    )}
                  </label>
                  {missingJustification && (
                    <span className="text-[11px] font-medium text-rose-600">
                      Requis avant validation
                    </span>
                  )}
                </div>
                <textarea
                  rows={3}
                  required={hasDiscrepancy}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    hasDiscrepancy
                      ? isSurplus
                        ? 'Expliquez l’excédent constaté (ex : rendu monnaie non retiré, appoint client, vente à vérifier)...'
                        : 'Expliquez le manquant constaté (ex : petite dépense non saisie, erreur de rendu monnaie)...'
                      : 'Observations éventuelles sur la journée...'
                  }
                  className={`w-full rounded-lg border px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none transition resize-none ${
                    missingJustification
                      ? 'border-rose-300 bg-rose-50/40 focus:border-rose-600 focus:bg-white'
                      : 'border-slate-200 bg-slate-50 focus:border-slate-900 focus:bg-white'
                  }`}
                />
              </div>
            </div>
          </div>
        </form>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Banknote className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              Cash compté :{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {actualCashTotal.toLocaleString('fr-FR')} F
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              form="close-cash-session-form"
              disabled={isSubmitting || missingJustification}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                isSubmitting || missingJustification
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  : 'bg-slate-900 hover:bg-slate-800 text-white cursor-pointer'
              }`}
            >
              <Lock className="w-4 h-4" />
              {isSubmitting
                ? 'Clôture en cours...'
                : 'Clôturer la caisse & Générer Ticket Z'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
