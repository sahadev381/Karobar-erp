import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { ShiftClosing, makeSafeId } from '../types/erp';
import { OperationType, db, handleFirestoreError } from './firebase';

export type ShiftClosingInput = Omit<ShiftClosing, 'id' | 'ownerId' | 'createdAt'>;

function clampNonNeg(val: number, max = 100_000_000): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(max, Math.round(val * 100) / 100));
}

function clampFinite(val: number, min = -100_000_000, max = 100_000_000): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(min, Math.min(max, Math.round(val * 100) / 100));
}

export async function fetchShiftClosings(uid: string): Promise<ShiftClosing[]> {
  const path = `users/${uid}/shifts`;
  try {
    const q = query(
      collection(db, 'users', uid, 'shifts'),
      where('ownerId', '==', uid),
      limit(150)
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ShiftClosing, 'id'>) }));
    return rows.sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      const aMs = a.createdAt?.toMillis?.() ?? 0;
      const bMs = b.createdAt?.toMillis?.() ?? 0;
      return bMs - aMs || b.shiftNo.localeCompare(a.shiftNo);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createShiftClosing(
  uid: string,
  input: ShiftClosingInput
): Promise<ShiftClosing> {
  const id = makeSafeId('shift');
  const path = `users/${uid}/shifts/${id}`;
  const payload = {
    ownerId: uid,
    shiftNo: input.shiftNo.trim().slice(0, 40) || `Z-${input.date.replace(/-/g, '')}`,
    date: input.date,
    dateBs: input.dateBs.trim().slice(0, 30),
    cashierName: input.cashierName.trim().slice(0, 80),
    openingFloat: clampNonNeg(input.openingFloat),
    cashSales: clampNonNeg(input.cashSales),
    esewaSales: clampNonNeg(input.esewaSales),
    khaltiSales: clampNonNeg(input.khaltiSales),
    bankSales: clampNonNeg(input.bankSales),
    cardSales: clampNonNeg(input.cardSales),
    creditSales: clampNonNeg(input.creditSales),
    totalSales: clampNonNeg(input.totalSales),
    invoiceCount: Math.max(0, Math.min(100_000, Math.round(input.invoiceCount) || 0)),
    cashPaymentsIn: clampNonNeg(input.cashPaymentsIn),
    cashPaymentsOut: clampNonNeg(input.cashPaymentsOut),
    cashExpenses: clampNonNeg(input.cashExpenses),
    cashRefunds: clampNonNeg(input.cashRefunds),
    expectedCash: clampFinite(input.expectedCash),
    countedCash: clampNonNeg(input.countedCash),
    variance: clampFinite(input.variance),
    notes: input.notes.trim().slice(0, 300),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'shifts', id), payload);
    return {
      id,
      ...payload,
      createdAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteShiftClosing(uid: string, shiftId: string): Promise<void> {
  const path = `users/${uid}/shifts/${shiftId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'shifts', shiftId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
