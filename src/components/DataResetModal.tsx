import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useProjects } from '../context/ProjectContext';
import { useAuth } from '../context/AuthContext';
import { DataResetProgress, DataResetResult } from '../types';
import {
  AlertTriangle,
  Trash2,
  X,
  Loader2,
  CheckCircle2,
  ShieldAlert,
  Upload,
} from 'lucide-react';

interface DataResetModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCompleted?: (result: DataResetResult) => void;
  onOpenCompanyImport?: () => void;
}

export const DataResetModal: React.FC<DataResetModalProps> = ({
  isOpen,
  onClose,
  onCompleted,
  onOpenCompanyImport,
}) => {
  const {
    companies,
    allProjectsEver,
    invoices,
    payments,
    paymentFollowups,
    deleteAllCompaniesAndProjects,
  } = useProjects();
  const { userProfile, currentUser } = useAuth();

  const cleanEmail = (currentUser?.email || '').toLowerCase().trim();
  const isAdmin =
    cleanEmail === 'abkxai@gmail.com' ||
    (userProfile?.role === 'ADMIN' && userProfile?.approvalStatus === 'APPROVED');

  const [confirmInput, setConfirmInput] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [progress, setProgress] = useState<DataResetProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DataResetResult | null>(null);

  const isConfirmed = confirmInput.trim().toUpperCase() === 'DELETE ALL';
  const totalLiveRecords =
    companies.length +
    allProjectsEver.length +
    invoices.length +
    payments.length +
    paymentFollowups.length;

  const handleClose = () => {
    if (isDeleting) return;
    setConfirmInput('');
    setProgress(null);
    setError(null);
    setResult(null);
    onClose();
  };

  const handleExecuteReset = async () => {
    if (!isAdmin || !isConfirmed || isDeleting) return;
    setIsDeleting(true);
    setError(null);
    setProgress({
      phase: 'Preparing batch deletion...',
      deletedCount: 0,
      totalCount: totalLiveRecords,
    });

    try {
      const res = await deleteAllCompaniesAndProjects((p) => {
        setProgress(p);
      });
      setResult(res);
      onCompleted?.(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to delete records. Please verify your Admin permissions.');
    } finally {
      setIsDeleting(false);
    }
  };

  const progressPercent =
    progress && progress.totalCount > 0
      ? Math.min(100, Math.round((progress.deletedCount / progress.totalCount) * 100))
      : isDeleting
      ? 15
      : 0;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={handleClose}
            className="fixed inset-0 bg-[#0B1526]/65 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative bg-white rounded-2xl shadow-xl border border-[#E2E8F0] max-w-lg w-full overflow-hidden z-10 my-auto"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between bg-white">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#0F172A]">
                    Delete All Companies & Projects
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Permanent database reset for clean re-import
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleClose}
                className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg transition cursor-pointer disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-5 text-xs">
              {!isAdmin ? (
                <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-[#B91C1C] flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>Only approved Administrators can perform a full database reset.</span>
                </div>
              ) : result ? (
                <div className="space-y-4 py-2 text-center">
                  <div className="w-12 h-12 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#16A34A] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#0F172A]">
                      All Companies & Projects Cleared
                    </h3>
                    <p className="text-xs text-[#64748B] mt-1">
                      Project numbering has been reset to <span className="font-mono font-semibold text-[#0F172A]">PRJ-0001</span>. User accounts and Sales Representatives remain intact.
                    </p>
                  </div>

                  <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4 text-left divide-y divide-[#E2E8F0]">
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-[#475467]">Companies deleted</span>
                      <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                        {result.companiesDeleted}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-[#475467]">Projects deleted (active & trashed)</span>
                      <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                        {result.projectsDeleted}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-[#475467]">Invoices deleted</span>
                      <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                        {result.invoicesDeleted}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-[#475467]">Payment receipts deleted</span>
                      <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                        {result.paymentsDeleted}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-[#475467]">Payment follow-ups deleted</span>
                      <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                        {result.followupsDeleted}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* Warning Box */}
                  <div className="p-3.5 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-[#991B1B] space-y-1.5">
                    <div className="flex items-center gap-2 font-bold text-xs text-[#B91C1C]">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>This action is permanent and cannot be undone</span>
                    </div>
                    <p className="text-[12px] leading-relaxed text-[#7F1D1D]">
                      Every company account, active and trashed project, invoice, payment receipt, and payment follow-up will be permanently removed from Firestore, and the project code counter will reset to <span className="font-mono font-semibold">PRJ-0001</span>.
                    </p>
                  </div>

                  {/* Scope Summary Table */}
                  <div className="border border-[#E2E8F0] rounded-xl overflow-hidden">
                    <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between">
                      <span className="font-semibold text-[#334155]">Records to be wiped</span>
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-[#64748B]">
                        {totalLiveRecords} total docs
                      </span>
                    </div>
                    <div className="divide-y divide-[#F1F5F9] bg-white px-4">
                      <div className="py-2 flex items-center justify-between">
                        <span className="text-[#475467]">Client Companies</span>
                        <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                          {companies.length}
                        </span>
                      </div>
                      <div className="py-2 flex items-center justify-between">
                        <span className="text-[#475467]">Projects (Active, Returned & Trash)</span>
                        <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                          {allProjectsEver.length}
                        </span>
                      </div>
                      <div className="py-2 flex items-center justify-between">
                        <span className="text-[#475467]">Invoices</span>
                        <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                          {invoices.length}
                        </span>
                      </div>
                      <div className="py-2 flex items-center justify-between">
                        <span className="text-[#475467]">Payment Receipts</span>
                        <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                          {payments.length}
                        </span>
                      </div>
                      <div className="py-2 flex items-center justify-between">
                        <span className="text-[#475467]">Payment Follow-Ups</span>
                        <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                          {paymentFollowups.length}
                        </span>
                      </div>
                      <div className="py-2 flex items-center justify-between">
                        <span className="text-[#475467]">Project Code Counter</span>
                        <span className="font-mono tabular-nums font-semibold text-[#2563EB]">
                          Reset to PRJ-0001
                        </span>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-[#64748B]">
                    Preserved automatically: User accounts, access approvals, and Sales Representatives.
                  </p>

                  {/* Progress Indicator */}
                  {isDeleting && progress && (
                    <div className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#0F172A] flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#DC2626]" />
                          <span>{progress.phase}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[#475467]">
                          {progress.deletedCount} / {progress.totalCount}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-[#E2E8F0] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#DC2626] transition-all duration-200"
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {error && (
                    <div className="p-3 bg-[#FEF2F2] border border-[#FCA5A5] text-[#DC2626] rounded-xl text-xs font-medium">
                      {error}
                    </div>
                  )}

                  {/* Type-to-confirm input */}
                  <div className="space-y-1.5">
                    <label className="block font-semibold text-[#334155]">
                      Type <span className="font-mono text-[#DC2626]">DELETE ALL</span> to confirm
                    </label>
                    <input
                      type="text"
                      disabled={isDeleting}
                      value={confirmInput}
                      onChange={(e) => setConfirmInput(e.target.value)}
                      placeholder="DELETE ALL"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl font-mono text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#DC2626] focus:ring-1 focus:ring-[#DC2626] disabled:bg-slate-50"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleClose}
                className="px-4 py-2 bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] text-[#334155] font-semibold rounded-lg text-xs transition cursor-pointer whitespace-nowrap disabled:opacity-40"
              >
                {result ? 'Close' : 'Cancel'}
              </button>

              {result ? (
                onOpenCompanyImport && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClose();
                      onOpenCompanyImport();
                    }}
                    className="px-4 py-2 bg-[#2563EB] hover:bg-blue-700 text-white font-semibold rounded-lg text-xs shadow-xs flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import Companies Now</span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  disabled={!isAdmin || !isConfirmed || isDeleting}
                  onClick={handleExecuteReset}
                  className="px-4 py-2 bg-[#DC2626] hover:bg-red-700 text-white font-semibold rounded-lg text-xs shadow-xs flex items-center gap-2 transition cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:pointer-events-none"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Permanently Delete All</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
