import { create } from 'zustand';
import type { SessionPiece } from '../services/commons/types';

interface CommonsState {
  pieces: Record<string, SessionPiece[]>;
  remember: (accountId: string, piece: SessionPiece) => void;
}
// Temporary session receipts, explicitly not a replacement for P-M1b's Counter read.
export const useCommonsStore = create<CommonsState>((set) => ({
  pieces: {},
  remember: (accountId, piece) => set(state => ({ pieces: {
    ...state.pieces,
    [accountId]: [piece, ...(state.pieces[accountId] ?? []).filter(row => row.leaf.id !== piece.leaf.id)],
  } })),
}));
