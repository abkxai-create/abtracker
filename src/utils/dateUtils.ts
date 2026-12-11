/**
 * Date utilities adhering strictly to DD/MM/YYYY display format.
 * Pure date calculations are delegated to src/business/dateRules.ts.
 */
import {
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYY,
  toInputDateFormat,
  calculateDueDate,
  addDaysToDate,
  calculateExtendedDueDate,
  calculateTotalHireDays,
  calculateExtensionDetails,
  calculateDiffDays,
  type DueStatusInfo,
} from '../business/dateRules';

export {
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYY,
  toInputDateFormat,
  calculateDueDate,
  addDaysToDate,
  calculateExtendedDueDate,
  calculateTotalHireDays,
  calculateExtensionDetails,
  calculateDiffDays,
};
export type { DueStatusInfo };

export function getDueStatus(
  dueDateStr: string,
  projectStatus: string,
  _paymentStatus?: string
): DueStatusInfo {
  // RETURNED or CLOSED projects: materials are demobilized and returned to yard.
  // They are never counted as overdue hire period.
  if (projectStatus === 'RETURNED' || projectStatus === 'CLOSED') {
    return {
      diffDays: 0,
      label: projectStatus === 'RETURNED' ? 'Returned' : 'Closed',
      isOverdue: false,
      isDueToday: false,
      isDueSoon: false,
      badgeColorClass:
        projectStatus === 'RETURNED'
          ? 'bg-[#F8FAFC] text-[#475467] border border-[#CBD5E1] font-semibold text-[10.5px]'
          : 'bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1] font-semibold text-[10.5px]',
    };
  }

  const diffDays = calculateDiffDays(dueDateStr);

  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return {
      diffDays,
      label: `${overdueDays} ${overdueDays === 1 ? 'day' : 'days'} overdue`,
      isOverdue: true,
      isDueToday: false,
      isDueSoon: false,
      badgeColorClass: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] font-bold text-[10.5px]',
    };
  }

  if (diffDays === 0) {
    return {
      diffDays: 0,
      label: 'Due Today',
      isOverdue: false,
      isDueToday: true,
      isDueSoon: true,
      badgeColorClass: 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] font-bold text-[10.5px]',
    };
  }

  const isDueSoon = diffDays <= 7;
  return {
    diffDays,
    label: `${diffDays} ${diffDays === 1 ? 'day' : 'days'} remaining`,
    isOverdue: false,
    isDueToday: false,
    isDueSoon,
    badgeColorClass: isDueSoon
      ? 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] font-semibold text-[10.5px]'
      : 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] font-semibold text-[10.5px]',
  };
}
