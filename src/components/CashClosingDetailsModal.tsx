import React from 'react';
import { useStore } from '../context/StoreContext';
import {
  X,
  Receipt,
  FileDown,
  Banknote,
  CheckCircle2,
  AlertTriangle,
  Smartphone,
} from 'lucide-react';
import { CashRegisterClosing } from '../types';
import { downloadCashRegisterClosingPDF } from '../services/pdfService';
import { hasAnyBreakdownEntry } from '../utils/paymentUtils';

interface CashClosingDetailsModalProps {
  closing: CashRegisterClosing | null;
  onClose: () => void;
}

export const CashClosingDetailsModal: React.FC<CashClosingDetailsModalProps> = ({
  closing,
  onClose,
}) => {
  const { currentBoutique } = useStore();

  if (!closing) return null;

  const count = closing.countedCash;
  const isBalanced = closing.status === 'equilibre';
  const isSurplus = closing.status === 'excedent';
  const cashExpenses = closing.theoreticalCashExpenses || 0;
  const cashRefunds = closing.theoreticalCashRefunds || 0;
  const openingFund = closing.openingCashFund || 0;
  const expectedCash =
    closing.expectedCashTotal ??
    openingFund + closing.theoreticalCash - cashExpenses - cashRefunds;

  const showBreakdownTable =
    closing.countingMode === 'denominations' ||
    (closing.countingMode === undefined && hasAnyBreakdownEntry(count));

  const handleDownloadPDF = () => {
    downloadCashRegisterClosingPDF(closing, currentBoutique);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-xl w-full my-auto overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-900 text-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-white shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold">
                Ticket Z — {closing.closingNumber}
                {closing.sessionNumber ? ` (${closing.sessionNumber})` : ''}
              </h2>
              <p className="text-xs text-slate-300 font-mono tabular-nums">
                Clôturé le {closing.closedAt} · {closing.closedByUserName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 text-slate-900 text-xs">
          {/* Session opening metadata if present */}
          {(closing.openedAt || closing.openedByUserName) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2">
              {closing.openedAt && (
                <span>
                  Ouverture : <strong className="font-mono tabular-nums text-slate-900">{closing.openedAt}</strong>
                </span>
              )}
              {closing.openedByUserName && (
                <>
                  <span className="text-slate-300">·</span>
                  <span>
                    Par : <strong className="text-slate-900">{closing.openedByUserName}</strong>
                  </span>
                </>
              )}
              <span className="text-slate-300">·</span>
              <span>
                Ventes : <strong className="font-mono tabular-nums text-slate-900">{closing.ordersCount}</strong>
              </span>
            </div>
          )}

          {/* Status banner */}
          <div
            className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
              isBalanced
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : isSurplus
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {isBalanced ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span className="font-bold">
                {isBalanced
                  ? 'Conforme — Caisse équilibrée'
                  : isSurplus
                  ? 'Écart constaté : Excédent de caisse'
                  : 'Écart constaté : Manquant de caisse'}
              </span>
            </div>
            <span className="font-mono font-bold tabular-nums text-sm whitespace-nowrap">
              {isBalanced
                ? '0 F'
                : isSurplus
                ? `+${closing.cashDifference.toLocaleString('fr-FR')} F`
                : `${closing.cashDifference.toLocaleString('fr-FR')} F`}
            </span>
          </div>

          {/* Cash reconciliation breakdown */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Rapprochement espèces
            </h4>
            <div className="flex justify-between">
              <span className="text-slate-600">Fond de caisse initial</span>
              <span className="font-mono font-semibold tabular-nums">{openingFund.toLocaleString('fr-FR')} F</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">+ Ventes encaissées en espèces</span>
              <span className="font-mono font-semibold tabular-nums text-emerald-700">
                +{closing.theoreticalCash.toLocaleString('fr-FR')} F
              </span>
            </div>
            {cashExpenses > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">− Dépenses payées en espèces</span>
                <span className="font-mono font-semibold tabular-nums text-rose-700">
                  −{cashExpenses.toLocaleString('fr-FR')} F
                </span>
              </div>
            )}
            {cashRefunds > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">− Remboursements espèces</span>
                <span className="font-mono font-semibold tabular-nums text-rose-700">
                  −{cashRefunds.toLocaleString('fr-FR')} F
                </span>
              </div>
            )}
            <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-slate-900">
              <span>Cash attendu en caisse</span>
              <span className="font-mono tabular-nums">{expectedCash.toLocaleString('fr-FR')} FCFA</span>
            </div>
            <div className="flex justify-between font-bold text-slate-900">
              <span>Cash physique compté</span>
              <span className="font-mono tabular-nums">{closing.actualCashTotal.toLocaleString('fr-FR')} FCFA</span>
            </div>
          </div>

          {/* Mobile money summary */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  <Smartphone className="w-3.5 h-3.5 text-sky-600" />
                  Wave
                </span>
                <span className={closing.waveConfirmed ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                  {closing.waveConfirmed ? 'Vérifié' : 'Non coché'}
                </span>
              </div>
              <p className="font-mono text-sm font-bold tabular-nums text-slate-900">
                {closing.theoreticalWave.toLocaleString('fr-FR')} F
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  <Smartphone className="w-3.5 h-3.5 text-orange-600" />
                  Orange Money
                </span>
                <span className={closing.orangeMoneyConfirmed ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                  {closing.orangeMoneyConfirmed ? 'Vérifié' : 'Non coché'}
                </span>
              </div>
              <p className="font-mono text-sm font-bold tabular-nums text-slate-900">
                {closing.theoreticalOrangeMoney.toLocaleString('fr-FR')} F
              </p>
            </div>
          </div>

          {/* Counting detail: direct amount vs billetage table */}
          <div>
            <h4 className="font-bold text-slate-800 uppercase text-[11px] tracking-wider mb-2 flex items-center gap-1.5">
              <Banknote className="w-3.5 h-3.5 text-slate-600" />
              {showBreakdownTable ? 'Détail du billetage' : 'Mode de comptage'}
            </h4>
            {showBreakdownTable && count ? (
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Coupure</th>
                      <th className="py-2 px-3 text-center">Quantité</th>
                      <th className="py-2 px-3 text-right">Sous-total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    <tr>
                      <td className="py-2 px-3 font-sans font-medium">10 000 FCFA</td>
                      <td className="py-2 px-3 text-center">{count.b10000 || 0}</td>
                      <td className="py-2 px-3 text-right font-semibold">{((count.b10000 || 0) * 10000).toLocaleString('fr-FR')} F</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-sans font-medium">5 000 FCFA</td>
                      <td className="py-2 px-3 text-center">{count.b5000 || 0}</td>
                      <td className="py-2 px-3 text-right font-semibold">{((count.b5000 || 0) * 5000).toLocaleString('fr-FR')} F</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-sans font-medium">2 000 FCFA</td>
                      <td className="py-2 px-3 text-center">{count.b2000 || 0}</td>
                      <td className="py-2 px-3 text-right font-semibold">{((count.b2000 || 0) * 2000).toLocaleString('fr-FR')} F</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-sans font-medium">1 000 FCFA</td>
                      <td className="py-2 px-3 text-center">{count.b1000 || 0}</td>
                      <td className="py-2 px-3 text-right font-semibold">{((count.b1000 || 0) * 1000).toLocaleString('fr-FR')} F</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-sans font-medium">500 FCFA</td>
                      <td className="py-2 px-3 text-center">{count.b500 || 0}</td>
                      <td className="py-2 px-3 text-right font-semibold">{((count.b500 || 0) * 500).toLocaleString('fr-FR')} F</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-sans font-medium">Pièces en vrac</td>
                      <td className="py-2 px-3 text-center">—</td>
                      <td className="py-2 px-3 text-right font-semibold">{(count.coinsTotal || 0).toLocaleString('fr-FR')} F</td>
                    </tr>
                    <tr className="bg-slate-50 font-bold">
                      <td className="py-2 px-3 font-sans">TOTAL ESPÈCES</td>
                      <td className="py-2 px-3 text-center">—</td>
                      <td className="py-2 px-3 text-right text-slate-900">{closing.actualCashTotal.toLocaleString('fr-FR')} FCFA</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex items-center justify-between">
                <span className="text-slate-600">Saisie par montant direct (sans billetage détaillé)</span>
                <span className="font-mono font-bold tabular-nums text-slate-900">
                  {closing.actualCashTotal.toLocaleString('fr-FR')} FCFA
                </span>
              </div>
            )}
          </div>

          {/* Justification / Observations */}
          {closing.notes && (
            <div
              className={`p-3.5 rounded-xl border ${
                isBalanced
                  ? 'bg-slate-50 border-slate-200'
                  : isSurplus
                  ? 'bg-amber-50/70 border-amber-200'
                  : 'bg-rose-50/70 border-rose-200'
              }`}
            >
              <span className="text-[10px] uppercase font-bold text-slate-600 block mb-1">
                {isBalanced ? 'Remarques de clôture' : 'Justification de l’écart'}
              </span>
              <p className="text-slate-900">{closing.notes}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Fermer
          </button>

          <button
            type="button"
            onClick={handleDownloadPDF}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Télécharger Ticket Z (PDF)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
