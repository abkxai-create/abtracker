import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeMobileNumber,
  parseMultiplePhones,
  mergeCompanyPhones,
  toCompanyCanonicalKey,
  isCompanyMatch,
  deduplicateCompanyRecords,
} from '../../src/utils/companyUtils';
import { CompanyRecord } from '../../src/types';

test('normalizeMobileNumber restores UAE leading zeros and normalizes +971 prefix', () => {
  assert.equal(normalizeMobileNumber('+971 50 101 1657'), '0501011657');
  assert.equal(normalizeMobileNumber(524231250), '0524231250');
  assert.equal(normalizeMobileNumber('056-9934694'), '0569934694');
});

test('parseMultiplePhones splits slash-delimited and multi-number strings cleanly', () => {
  const res = parseMultiplePhones('0501011657/0569934694/545613877');
  assert.equal(res.primary, '0501011657');
  assert.deepEqual(res.additional, ['0569934694', '0545613877']);
  assert.deepEqual(res.allNormalized, ['0501011657', '0569934694', '0545613877']);
});

test('mergeCompanyPhones deduplicates numbers across primary, additional, and incoming entries', () => {
  const merged = mergeCompanyPhones('0501011657', ['0569934694'], '+971 50 101 1657 / 0521112233');
  assert.equal(merged.primary, '0501011657');
  assert.deepEqual(merged.allNormalized, ['0501011657', '0569934694', '0521112233']);
});

test('toCompanyCanonicalKey & isCompanyMatch normalize legal suffixes without merging distinct businesses', () => {
  assert.equal(toCompanyCanonicalKey('Sanvee Building Contracting L.L.C.'), 'sanvee building contracting');
  assert.equal(isCompanyMatch('Sanvee Building Contracting LLC', 'SANVEE BUILDING CONTRACTING L.L.C'), true);
  assert.equal(isCompanyMatch('ABC Contracting', 'ABC Contracting & Engineering'), false);
});

test('deduplicateCompanyRecords merges duplicate companies and preserves all phone numbers', () => {
  const dupes: CompanyRecord[] = [
    {
      id: 'comp_1',
      companyName: 'Apex Scaffolding LLC',
      normalizedName: 'apex scaffolding',
      mobile: '0501011657',
      defaultSalespersonId: 'sp_1',
      defaultSalespersonName: 'OFFICE',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
    {
      id: 'comp_apex_scaffolding',
      companyName: 'APEX SCAFFOLDING L.L.C.',
      normalizedName: 'apex scaffolding',
      mobile: '0569934694',
      defaultSalespersonId: 'sp_1',
      defaultSalespersonName: 'OFFICE',
      createdAt: '2026-02-01',
      updatedAt: '2026-02-01',
    },
  ];

  const deduped = deduplicateCompanyRecords(dupes);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].id, 'comp_apex_scaffolding');
  assert.deepEqual(deduped[0].normalizedMobiles, ['0569934694', '0501011657']);
});
