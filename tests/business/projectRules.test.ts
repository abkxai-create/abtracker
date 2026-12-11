import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canTransitionProject,
  isProjectActiveOnSite,
  isProjectReturnedOrClosed,
} from '../../src/business/projectRules';

test('canTransitionProject permits valid lifecycle transitions and rejects invalid ones', () => {
  assert.equal(canTransitionProject('ACTIVE', 'EXTENDED'), true);
  assert.equal(canTransitionProject('ACTIVE', 'RETURNED'), true);
  assert.equal(canTransitionProject('EXTENDED', 'RETURNED'), true);
  assert.equal(canTransitionProject('CANCELLED', 'RETURNED'), false);
  assert.equal(canTransitionProject('RETURNED', 'RETURNED'), true);
});

test('isProjectActiveOnSite identifies on-site states accurately', () => {
  assert.equal(isProjectActiveOnSite('ACTIVE'), true);
  assert.equal(isProjectActiveOnSite('EXTENDED'), true);
  assert.equal(isProjectActiveOnSite('ON_HOLD'), true);
  assert.equal(isProjectActiveOnSite('RETURNED'), false);
  assert.equal(isProjectActiveOnSite('CLOSED'), false);
  assert.equal(isProjectActiveOnSite('CANCELLED'), false);
});

test('isProjectReturnedOrClosed identifies demobilized states accurately', () => {
  assert.equal(isProjectReturnedOrClosed('RETURNED'), true);
  assert.equal(isProjectReturnedOrClosed('CLOSED'), true);
  assert.equal(isProjectReturnedOrClosed('ACTIVE'), false);
});
