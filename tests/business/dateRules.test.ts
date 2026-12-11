import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDateDDMMYYYY,
  calculateDueDate,
  calculateExtendedDueDate,
  calculateTotalHireDays,
  calculateExtensionDetails,
  getDueStatus,
  addDaysToDate,
  toInputDateFormat,
} from '../../src/business/dateRules';

test('formatDateDDMMYYYY formats ISO YYYY-MM-DD strings as DD/MM/YYYY', () => {
  assert.equal(formatDateDDMMYYYY('2026-09-25'), '25/09/2026');
  assert.equal(formatDateDDMMYYYY('2026-03-01T14:30:00Z'), '01/03/2026');
  assert.equal(formatDateDDMMYYYY(null), '-');
});

test('calculateDueDate adds hire period days to delivery date', () => {
  assert.equal(calculateDueDate('2026-09-25', 30), '2026-10-25');
  assert.equal(calculateDueDate('2026-01-20', 20), '2026-02-09');
});

test('extension adds days to original due date and computes start = dueDate + 1', () => {
  const details = calculateExtensionDetails('2026-10-25', 30, 7);
  assert.equal(details.extensionStartDate, '2026-10-26');
  assert.equal(details.extensionEndDate, '2026-11-01');
  assert.equal(details.newDueDate, '2026-11-01');
  assert.equal(details.totalHireDays, 37);
  assert.equal(calculateExtendedDueDate('2026-10-25', 7), '2026-11-01');
  assert.equal(calculateTotalHireDays(30, 7), 37);
});

test('getDueStatus never flags RETURNED or CLOSED projects as overdue', () => {
  const returned = getDueStatus('2020-01-01', 'RETURNED');
  assert.equal(returned.isOverdue, false);
  assert.equal(returned.label, 'Returned');

  const closed = getDueStatus('2020-01-01', 'CLOSED');
  assert.equal(closed.isOverdue, false);
  assert.equal(closed.label, 'Closed');
});

test('getDueStatus evaluates overdue, due today, due soon, and active remaining states', () => {
  const todayStr = toInputDateFormat(new Date());
  const dueToday = getDueStatus(todayStr, 'ACTIVE');
  assert.equal(dueToday.isDueToday, true);
  assert.equal(dueToday.label, 'Due Today');

  const pastDue = getDueStatus(addDaysToDate(todayStr, -4), 'ACTIVE');
  assert.equal(pastDue.isOverdue, true);
  assert.equal(pastDue.label, '4 days overdue');

  const dueSoon = getDueStatus(addDaysToDate(todayStr, 5), 'EXTENDED');
  assert.equal(dueSoon.isOverdue, false);
  assert.equal(dueSoon.isDueSoon, true);
  assert.equal(dueSoon.label, '5 days remaining');
});
