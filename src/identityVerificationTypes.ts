import type { IDType } from './store';

export type IdentityVerificationContext = 'exhibitor' | 'signee' | 'ticket' | 'ticket_import';

export type IdentityVerificationSubject = {
  clientRef: string;
  name: string;
  idType: IDType;
  idNumber: string;
};

export type IdentityVerificationOutcome =
  | 'verified'
  | 'mismatched'
  | 'invalid_id'
  | 'invalid_name'
  | 'not_found'
  | 'unavailable';

export type IdentityVerificationResult = {
  clientRef: string;
  status: 'local_only' | 'verified' | 'failed' | 'unavailable';
  outcome?: IdentityVerificationOutcome;
  receipt?: string;
  expiresAt?: number;
  requestId?: string;
};

export type IdentityVerificationRowStatus =
  | 'local_only'
  | 'idle'
  | 'checking'
  | 'verified'
  | 'failed'
  | 'unavailable';
