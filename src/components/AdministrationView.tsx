import React, { useState } from 'react';
import { Project } from '../types';
import { useAuth } from '../context/AuthContext';
import { useProjects } from '../context/ProjectContext';
import { UsersView } from './UsersView';
import { RecentActivityView } from './RecentActivityView';
import { TrashView } from './TrashView';
import { SalesCustomersView } from './SalesCustomersView';
import {
  Users,
  Activity,
  Trash2,
  Building,
  UserCheck,
  Sliders,
  Database,
  Upload,
  AlertTriangle,
} from 'lucide-react';

export type SettingsSubTab =
  | 'companies'
  | 'salespersons'
  | 'users'
  | 'activity'
  | 'trash'
  | 'data_management';

interface AdministrationViewProps {
  onViewProject: (project: Project) => void;
  onEditProject?: (project: Project) => void;
  onCopyProject?: (project: Project) => void;
  onOpenCompanyImport?: () => void;
  onOpenDataReset?: () => void;
  initialSubTab?: SettingsSubTab;
}

export const AdministrationView: React.FC<AdministrationViewProps> = ({
  onViewProject,
  onEditProject,
  onCopyProject,
  onOpenCompanyImport,
  onOpenDataReset,
  initialSubTab = 'companies',
}) => {
  const { userProfile, pendingUsersCount, currentUser } = useAuth();
  const {
    trashedProjects,
    companies,
    salespersons,
    allProjectsEver,
    invoices,
    payments,
    paymentFollowups,
  } = useProjects();
  const cleanEmail = (currentUser?.email || '').toLowerCase().trim();
  const isRootAdmin = cleanEmail === 'abkxai@gmail.com';
  const isAdmin = isRootAdmin || (userProfile?.role === 'ADMIN' && userProfile?.approvalStatus === 'APPROVED');

  const [activeSubTab, setActiveSubTab] = useState<SettingsSubTab>(initialSubTab);

  return (
    <div className="space-y-4">
      {/* Settings Navigation Header */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs p-3 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight flex items-center gap-2">
              <Sliders className="w-5 h-5 text-[#2563EB]" />
              <span>Settings & CRM Hub</span>
            </h1>
            <p className="text-xs text-[#64748B] font-normal mt-0.5">
              Client directories, sales engineer assignments, bulk imports, user permissions, and recovery audit
            </p>
          </div>
        </div>

        {/* Clean Sub-Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[#E2E8F0] pb-2 scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveSubTab('companies')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
              activeSubTab === 'companies'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
            }`}
          >
            <Building className="w-3.5 h-3.5" />
            <span>Companies Directory</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums ${
                activeSubTab === 'companies' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {companies.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('salespersons')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
              activeSubTab === 'salespersons'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Sales Representatives</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums ${
                activeSubTab === 'salespersons' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {salespersons.length}
            </span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveSubTab('data_management')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                activeSubTab === 'data_management'
                  ? 'bg-[#2563EB] text-white shadow-xs'
                  : 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Data Import & Reset</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveSubTab('users')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
              activeSubTab === 'users'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>User Approvals & Access</span>
            {pendingUsersCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-rose-500 text-white">
                {pendingUsersCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('activity')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
              activeSubTab === 'activity'
                ? 'bg-[#0F172A] text-white shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Audit Trail</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('trash')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
              activeSubTab === 'trash'
                ? 'bg-[#DC2626] text-white shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Trash Bin</span>
            {trashedProjects.length > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums ${
                  activeSubTab === 'trash' ? 'bg-white/20 text-white' : 'bg-[#FEE2E2] text-[#DC2626]'
                }`}
              >
                {trashedProjects.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Tab Panels */}
      <div>
        {activeSubTab === 'companies' && (
          <SalesCustomersView
            onViewProject={onViewProject}
            onEditProject={onEditProject}
            onCopyProject={onCopyProject}
            onOpenCompanyImport={onOpenCompanyImport}
          />
        )}
        {activeSubTab === 'salespersons' && (
          <SalesCustomersView
            onViewProject={onViewProject}
            onEditProject={onEditProject}
            onCopyProject={onCopyProject}
            onOpenCompanyImport={onOpenCompanyImport}
          />
        )}
        {activeSubTab === 'data_management' && isAdmin && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Bulk Company Import Card */}
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-[#EFF6FF] text-[#2563EB] border border-[#BFDBFE]">
                    <Upload className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-[#0F172A]">Bulk Import Companies</h2>
                    <p className="text-xs text-[#64748B]">
                      Upload Excel/CSV or paste directly from Excel
                    </p>
                  </div>
                </div>
                <p className="text-xs text-[#475467] leading-relaxed pt-1">
                  Imports legal company names, automatically splits multi-number phone lines (such as{' '}
                  <span className="font-mono text-[#0F172A]">0501011657/0569934694</span>) into Primary + Additional Phone Numbers, and auto-creates missing salespersons like{' '}
                  <span className="font-mono text-[#0F172A]">OFFICE</span>.
                </p>
                <div className="flex items-center gap-2 text-xs text-[#64748B] pt-1">
                  <span>
                    Current directory:{' '}
                    <strong className="font-mono tabular-nums text-[#0F172A]">
                      {companies.length}
                    </strong>{' '}
                    companies
                  </span>
                  <span>·</span>
                  <span>
                    <strong className="font-mono tabular-nums text-[#0F172A]">
                      {salespersons.length}
                    </strong>{' '}
                    salespersons
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={onOpenCompanyImport}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#2563EB] hover:bg-blue-700 text-white font-semibold rounded-lg text-xs shadow-xs transition cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Open Company Import Module</span>
                </button>
              </div>
            </div>

            {/* Delete All Companies & Projects Card */}
            <div className="bg-white rounded-xl border border-[#FECACA] p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-[#0F172A]">
                      Delete All Companies & Projects
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Wipe live operational records and reset numbering to PRJ-0001
                    </p>
                  </div>
                </div>
                <p className="text-xs text-[#475467] leading-relaxed pt-1">
                  Permanently deletes all Companies, Projects (including Trash), Invoices, Payment Receipts, and Follow-Ups, and resets the project code counter. User accounts and Sales Representatives are preserved.
                </p>
                <div className="flex items-center gap-2 flex-wrap text-xs text-[#64748B] pt-1 font-mono tabular-nums">
                  <span>{companies.length} companies</span>
                  <span>·</span>
                  <span>{allProjectsEver.length} projects</span>
                  <span>·</span>
                  <span>{invoices.length} invoices</span>
                  <span>·</span>
                  <span>{payments.length} payments</span>
                  <span>·</span>
                  <span>{paymentFollowups.length} follow-ups</span>
                </div>
              </div>

              <div className="pt-3 border-t border-[#FEE2E2]">
                <button
                  type="button"
                  onClick={onOpenDataReset}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#DC2626] hover:bg-red-700 text-white font-semibold rounded-lg text-xs shadow-xs transition cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete All Companies & Projects</span>
                </button>
              </div>
            </div>
          </div>
        )}
        {activeSubTab === 'users' && <UsersView />}
        {activeSubTab === 'activity' && <RecentActivityView />}
        {activeSubTab === 'trash' && <TrashView onViewProject={onViewProject} />}
      </div>
    </div>
  );
};
