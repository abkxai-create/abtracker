import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapSnapshotDocs,
  sortByIsoDateDesc,
  sortByTextAsc,
} from '../../src/data/collectionSubscriptions';

interface SampleDoc {
  id: string;
  name: string;
  createdAt?: string;
}

test('mapSnapshotDocs maps document ids and payloads cleanly', () => {
  const snapshot = {
    docs: [
      { id: 'doc_1', data: () => ({ id: 'stale_id', name: 'Alpha', createdAt: '2026-01-10T10:00:00Z' }) },
      { id: 'doc_2', data: () => ({ name: 'Beta', createdAt: '2026-02-15T10:00:00Z' }) },
    ],
  };

  const mapped = mapSnapshotDocs<SampleDoc>(snapshot);
  assert.equal(mapped.length, 2);
  // Firestore document id takes precedence over any stale embedded id field
  assert.equal(mapped[0].id, 'doc_1');
  assert.equal(mapped[0].name, 'Alpha');
  assert.equal(mapped[1].id, 'doc_2');
  assert.equal(mapped[1].name, 'Beta');
});

test('sortByIsoDateDesc orders newest ISO dates first and handles missing/invalid dates', () => {
  const items: SampleDoc[] = [
    { id: '1', name: 'Older', createdAt: '2026-01-01' },
    { id: '2', name: 'Missing' },
    { id: '3', name: 'Newest', createdAt: '2026-05-20' },
  ];

  const sorted = [...items].sort(sortByIsoDateDesc((item) => item.createdAt));
  assert.deepEqual(
    sorted.map((i) => i.id),
    ['3', '1', '2']
  );
});

test('sortByTextAsc sorts alphabetically while tolerating empty values', () => {
  const items: SampleDoc[] = [
    { id: '1', name: 'Zeta Contracting' },
    { id: '2', name: '' },
    { id: '3', name: 'Apex Scaffolding' },
  ];

  const sorted = [...items].sort(sortByTextAsc((item) => item.name));
  assert.deepEqual(
    sorted.map((i) => i.id),
    ['2', '3', '1']
  );
});
