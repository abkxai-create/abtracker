import React from 'react';
import { NavigationTab, Project } from '../types';
import { ProjectsView } from './ProjectsView';
import { PaymentsCollectionsView } from './PaymentsCollectionsView';
import { CompaniesView } from './CompaniesView';
import { AdministrationView, SettingsSubTab } from './AdministrationView';
import { SalespersonDashboard } from './SalespersonDashboard';

interface WorkspacePagesProps {
  currentTab: NavigationTab;
  isSalesperson: boolean;
  selectedCompanyId: string | null;
  onClearSelectedCompany: () => void;
  onViewProject: (project: Project) => void;
  onEditProject: (project: Project) => void;
  onCopyProject: (project: Project) => void;
  onDeleteProject: (project: Project) => void;
  onAddFollowup: (project: Project) => void;
  onOpenAddModal: (companyName?: string) => void;
  onOpenProjectImport: () => void;
  onOpenCompanyImport: () => void;
  onOpenDataReset: () => void;
}

export const WorkspacePages: React.FC<WorkspacePagesProps> = ({
  currentTab,
  isSalesperson,
  selectedCompanyId,
  onClearSelectedCompany,
  onViewProject,
  onEditProject,
  onCopyProject,
  onDeleteProject,
  onAddFollowup,
  onOpenAddModal,
  onOpenProjectImport,
  onOpenCompanyImport,
  onOpenDataReset,
}) => {
  if (isSalesperson) {
    return (
      <SalespersonDashboard
        onViewProject={onViewProject}
        onEditProject={onEditProject}
        onOpenAddModal={onOpenAddModal}
      />
    );
  }

  const getSettingsSubTab = (): SettingsSubTab => {
    if (currentTab === 'companies' || currentTab === 'sales_customers') return 'companies';
    if (currentTab === 'trash') return 'trash';
    if (currentTab === 'recent_activity') return 'activity';
    if (currentTab === 'users') return 'users';
    return 'companies';
  };

  if (
    currentTab === 'projects' ||
    currentTab === 'dashboard' ||
    currentTab === 'all_projects' ||
    currentTab === 'returned' ||
    currentTab === 'returned_projects'
  ) {
    return (
      <ProjectsView
        onViewProject={onViewProject}
        onEditProject={onEditProject}
        onCopyProject={onCopyProject}
        onDeleteProject={onDeleteProject}
        onAddFollowup={onAddFollowup}
        onOpenAddModal={onOpenAddModal}
        onOpenImport={onOpenProjectImport}
        initialFilterTab={
          currentTab === 'returned' || currentTab === 'returned_projects'
            ? 'RETURNED'
            : 'ALL'
        }
      />
    );
  }

  if (
    currentTab === 'collections' ||
    currentTab === 'payments_collections' ||
    currentTab === 'payment_followup'
  ) {
    return (
      <PaymentsCollectionsView
        onViewProject={onViewProject}
        onEditProject={onEditProject}
      />
    );
  }

  if (currentTab === 'companies') {
    return (
      <CompaniesView
        onViewProject={onViewProject}
        onEditProject={onEditProject}
        onOpenAddModal={onOpenAddModal}
        onOpenCompanyImport={onOpenCompanyImport}
        onOpenDataReset={onOpenDataReset}
        initialSelectedCompanyId={selectedCompanyId}
        onClearInitialCompany={onClearSelectedCompany}
      />
    );
  }

  if (
    currentTab === 'administration' ||
    currentTab === 'settings' ||
    currentTab === 'sales_customers' ||
    currentTab === 'trash' ||
    currentTab === 'users' ||
    currentTab === 'recent_activity'
  ) {
    return (
      <AdministrationView
        onViewProject={onViewProject}
        onEditProject={onEditProject}
        onCopyProject={onCopyProject}
        onOpenCompanyImport={onOpenCompanyImport}
        onOpenDataReset={onOpenDataReset}
        initialSubTab={getSettingsSubTab()}
      />
    );
  }

  return null;
};
