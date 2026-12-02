export type ScanLookupState = 'idle' | 'loading' | 'ready' | 'error';

export function canConfirmResolvedScan(
  state: ScanLookupState,
  info: { _isForged?: boolean; _isNotYet?: boolean; _isExpired?: boolean } | null,
): boolean {
  return state === 'ready'
    && !!info
    && !info._isForged
    && !info._isNotYet
    && !info._isExpired;
}
