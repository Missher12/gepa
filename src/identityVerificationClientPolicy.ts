import { ID_REGEX, type IDType } from './store';

export type NormalizedIdentityVerificationSubject = {
  name: string;
  idType: IDType;
  idNumber: string;
};

export type IdentityVerificationAttempt = {
  generation: number;
  subject: NormalizedIdentityVerificationSubject;
};

export function normalizeIdentityVerificationClientSubject(subject: {
  name: unknown;
  idType: unknown;
  idNumber: unknown;
}): NormalizedIdentityVerificationSubject {
  const idType = subject.idType === 'passport' || subject.idType === 'hk_macau_taiwan'
    ? subject.idType
    : 'idcard';
  return {
    name: typeof subject.name === 'string' ? subject.name.trim().normalize('NFC') : '',
    idType,
    idNumber: typeof subject.idNumber === 'string' ? subject.idNumber.trim().toUpperCase() : '',
  };
}

export function identityVerificationTrigger(input: {
  enabled: boolean;
  name: unknown;
  idType: unknown;
  idNumber: unknown;
  composing: boolean;
}): 'local_only' | 'idle' | 'ready' {
  const subject = normalizeIdentityVerificationClientSubject(input);
  if (!input.enabled || subject.idType !== 'idcard') return 'local_only';
  if (input.composing || !subject.name || !ID_REGEX.idcard.test(subject.idNumber)) return 'idle';
  return 'ready';
}

export function createIdentityVerificationAttempt(
  previousGeneration: number,
  subject: { name: unknown; idType: unknown; idNumber: unknown },
): IdentityVerificationAttempt {
  return {
    generation: Math.max(0, Math.floor(Number(previousGeneration) || 0)) + 1,
    subject: normalizeIdentityVerificationClientSubject(subject),
  };
}

export function isCurrentIdentityVerificationResponse(
  attempt: IdentityVerificationAttempt,
  currentGeneration: number,
  currentSubject: { name: unknown; idType: unknown; idNumber: unknown },
): boolean {
  if (attempt.generation !== currentGeneration) return false;
  const normalized = normalizeIdentityVerificationClientSubject(currentSubject);
  return attempt.subject.name === normalized.name
    && attempt.subject.idType === normalized.idType
    && attempt.subject.idNumber === normalized.idNumber;
}
