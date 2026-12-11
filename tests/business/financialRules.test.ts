import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAED,
  getProjectRentalBreakdown,
  calculateProjectFinancials,
} from '../../src/business/financialRules';
import { Project, PaymentReceipt } from '../../src/types';

function makeBaseProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'prj_test_1',
    projectCode: 'PRJ-0101',
    company: 'Test Contracting LLC',
    mobile: '0501234567',
    projectReference: 'LPO-101',
    scaffoldingType: 'RENTAL',
    hirePeriodDays: 30,
    deliveryDate: '2025-01-01',
    dueDate: '2025-01-31',
    isDueDateOverridden: false,
    projectStatus: 'ACTIVE',
    paymentStatus: 'NOT_PAID',
    remarks: '',
    contractAmount: 10000,
    createdBy: 'u1',
    createdAt: '2025-01-01T00:00:00Z',
    updatedBy: 'u1',
    updatedAt: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

test('formatAED formats AED amounts consistently', () => {
  assert.equal(formatAED(1500), 'AED 1,500');
  assert.equal(formatAED(3412.5), 'AED 3,412.5');
  assert.equal(formatAED(null), 'AED 0');
});

test('getProjectRentalBreakdown preserves explicit multi-cycle extended rentalPeriods', () => {
  const project = makeBaseProject({
    projectStatus: 'EXTENDED',
    hirePeriodDays: 44,
    originalHirePeriodDays: 30,
    originalRentalAmount: 5000,
    extensionDays: 14,
    extensionRentalAmount: 2100,
    contractAmount: 7100,
    rentalPeriods: [
      {
        id: 'p1',
        periodType: 'ORIGINAL',
        startDate: '2025-01-01',
        endDate: '2025-01-31',
        durationDays: 30,
        amount: 5000,
        status: 'PAID',
        label: 'Original Hire (30 Days)',
      },
      {
        id: 'p2',
        periodType: 'EXTENSION',
        startDate: '2025-02-01',
        endDate: '2025-02-07',
        durationDays: 7,
        amount: 1000,
        status: 'PENDING',
        label: 'Extension #1 (7 Days)',
      },
      {
        id: 'p3',
        periodType: 'EXTENSION',
        startDate: '2025-02-08',
        endDate: '2025-02-14',
        durationDays: 7,
        amount: 1100,
        status: 'PENDING',
        label: 'Extension #2 (7 Days)',
      },
    ],
  });

  const breakdown = getProjectRentalBreakdown(project);
  assert.equal(breakdown.hasExtension, true);
  assert.equal(breakdown.originalHirePeriodDays, 30);
  assert.equal(breakdown.originalRentalAmount, 5000);
  assert.equal(breakdown.extensionDays, 14);
  assert.equal(breakdown.extensionRentalAmount, 2100);
  assert.equal(breakdown.totalRentalAmount, 7100);
  assert.equal(breakdown.rentalPeriods.length, 3);
});

test('calculateProjectFinancials tracks partial and full payment receipts accurately', () => {
  const project = makeBaseProject({
    contractAmount: 10000,
    originalRentalAmount: 10000,
  });

  const partialPayment: PaymentReceipt = {
    id: 'pmt_1',
    projectId: project.id,
    projectCode: project.projectCode,
    company: project.company,
    paymentReceivedDate: '2025-01-15',
    paymentReceivedAmount: 4000,
    paymentMethod: 'Bank Transfer',
    createdAt: '2025-01-15T10:00:00Z',
    createdBy: 'u1',
  };

  const partialSummary = calculateProjectFinancials(project, [], [partialPayment]);
  assert.equal(partialSummary.totalReceived, 4000);
  assert.equal(partialSummary.outstandingAmount, 6000);
  assert.equal(partialSummary.paymentStatus, 'PARTIAL_PAID');

  const finalPayment: PaymentReceipt = {
    ...partialPayment,
    id: 'pmt_2',
    paymentReceivedAmount: 6000,
  };

  const paidSummary = calculateProjectFinancials(project, [], [partialPayment, finalPayment]);
  assert.equal(paidSummary.totalReceived, 10000);
  assert.equal(paidSummary.outstandingAmount, 0);
  assert.equal(paidSummary.paymentStatus, 'PAID');
});
