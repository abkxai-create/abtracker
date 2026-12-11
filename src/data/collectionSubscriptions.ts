import { onSnapshot, Query, DocumentData, FirestoreError } from 'firebase/firestore';

export interface SnapshotDocLike {
  id: string;
  data: () => unknown;
}

export interface SnapshotLike {
  docs: SnapshotDocLike[];
}

export function mapSnapshotDocs<T extends { id: string }>(snapshot: SnapshotLike): T[] {
  return snapshot.docs.map((docSnap) => ({
    ...(docSnap.data() as Omit<T, 'id'>),
    id: docSnap.id,
  })) as T[];
}

export function sortByIsoDateDesc<T>(getDate: (item: T) => string | undefined | null): (a: T, b: T) => number {
  return (a, b) => {
    const timeA = new Date(getDate(a) || 0).getTime();
    const timeB = new Date(getDate(b) || 0).getTime();
    return (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA);
  };
}

export function sortByTextAsc<T>(getText: (item: T) => string | undefined | null): (a: T, b: T) => number {
  return (a, b) => (getText(a) || '').localeCompare(getText(b) || '');
}

export interface CollectionSubscriptionOptions<T> {
  sort?: (a: T, b: T) => number;
  transform?: (items: T[]) => T[];
  onError?: (error: FirestoreError) => void;
  label?: string;
}

export function subscribeToCollection<T extends { id: string }>(
  source: Query<DocumentData>,
  onData: (items: T[]) => void,
  options?: CollectionSubscriptionOptions<T>
): () => void {
  return onSnapshot(
    source,
    (snapshot) => {
      let items = mapSnapshotDocs<T>(snapshot);
      if (options?.transform) {
        items = options.transform(items);
      }
      if (options?.sort) {
        items = [...items].sort(options.sort);
      }
      onData(items);
    },
    (error) => {
      if (options?.label) {
        console.error(`${options.label} listener error:`, error);
      } else {
        console.error('Firestore collection listener error:', error);
      }
      options?.onError?.(error);
    }
  );
}
