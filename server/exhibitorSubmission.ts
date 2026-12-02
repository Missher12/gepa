import { isValidIdentity, normalizeIdentity, validIdType } from './identityPolicy.js';
import {
  allocateExhibitorBadgeNumbers,
  repairMissingExhibitorBadgeNumbers,
} from '../shared/exhibitorBadgePolicy.js';

export class ExhibitorSubmissionError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'ExhibitorSubmissionError';
  }
}

export function validPhone(phone: unknown) {
  return typeof phone === 'string' && /^\d{5,15}$/.test(phone);
}

export { validIdType } from './identityPolicy.js';
export const MAX_EXHIBITOR_ATTENDEES = 200;

export type VerifiedIdentityMetadata = {
  status: 'verified';
  provider: 'tencent_faceid';
  verifiedAt: string;
};

export type ExhibitorIdentityVerificationMatcher = (subject: {
  eventId: string;
  name: string;
  idType: string;
  idNumber: string;
}) => VerifiedIdentityMetadata | null;

function boundedText(value: unknown, max: number) {
  return String(value || '').trim().slice(0, max);
}

function identityKey(idType: unknown, idNumber: unknown) {
  return normalizeIdentity(idType, idNumber)?.key || '';
}

function normalizeCapacity(value: unknown) {
  const configured = value === undefined || value === null || value === '' ? 5 : Number(value);
  return Number.isFinite(configured)
    ? Math.max(0, Math.min(Math.floor(configured), MAX_EXHIBITOR_ATTENDEES))
    : 5;
}

export function mergeExhibitorAttendees(input: {
  state: any;
  event: any;
  exhibitor: any;
  attendees: unknown;
  createId: () => string;
  matchIdentityVerification?: ExhibitorIdentityVerificationMatcher;
}) {
  const { state, event, exhibitor, createId } = input;
  const rawSignees = Array.isArray(state.signees) ? state.signees : [];
  const badgeRepair = repairMissingExhibitorBadgeNumbers(
    [{ id: event.id, exhibitors: [exhibitor] }],
    rawSignees,
  );
  const allSignees = badgeRepair.signees;
  const otherSignees = allSignees.filter((signee: any) => signee.exhibitorId !== exhibitor.id);
  const mySignees = allSignees.filter((signee: any) => signee.exhibitorId === exhibitor.id);
  const eventSignees = allSignees.filter((signee: any) => signee.eventId === event.id);
  const submitted = (Array.isArray(input.attendees) ? input.attendees : [])
    .filter((attendee: any) => attendee && (attendee.name || attendee.phone || attendee.idNumber));
  if (submitted.length === 0) {
    throw new ExhibitorSubmissionError(400, '请至少登记一名参会人员');
  }

  const maxAttendees = normalizeCapacity(exhibitor.maxAttendees);
  const available = Math.max(0, maxAttendees - mySignees.length);
  if (submitted.length > available) {
    throw new ExhibitorSubmissionError(400, `人数上限为 ${maxAttendees} 人，已有 ${mySignees.length} 人，仅可新增 ${available} 人`);
  }

  const existingIdentityOwners = new Map(
    eventSignees
      .map((signee: any) => [identityKey(signee.idType, signee.idNumber), signee.exhibitorId] as const)
      .filter(([identity]: readonly [string, unknown]) => Boolean(identity)),
  );
  const seenIdentities = new Set<string>();
  const normalized = submitted.map((raw: any, index: number) => {
    const name = boundedText(raw.name, 100);
    const phone = boundedText(raw.phone, 30);
    const idType = raw.idType || 'idcard';
    const idNumber = boundedText(raw.idNumber, 60).toUpperCase();
    if (!name || !phone || !idNumber) {
      throw new ExhibitorSubmissionError(400, `第 ${index + 1} 行信息不完整`);
    }
    if (!validPhone(phone)) {
      throw new ExhibitorSubmissionError(400, `第 ${index + 1} 行手机号不正确`);
    }
    if (!isValidIdentity(idType, idNumber)) {
      throw new ExhibitorSubmissionError(400, `第 ${index + 1} 行证件信息不正确`);
    }
    const normalizedIdentity = normalizeIdentity(idType, idNumber)!;
    const identity = normalizedIdentity.key;
    const owner = existingIdentityOwners.get(identity);
    if (owner && owner !== exhibitor.id) {
      throw new ExhibitorSubmissionError(409, `${name} 的证件已由其他展商登记，请联系主办方核实`);
    }
    if (owner === exhibitor.id || seenIdentities.has(identity)) {
      throw new ExhibitorSubmissionError(409, `${name} 的证件已登记，请勿重复提交`);
    }
    seenIdentities.add(identity);
    let identityVerification: VerifiedIdentityMetadata | undefined;
    if (event.identityVerificationEnabled === true && normalizedIdentity.idType === 'idcard') {
      identityVerification = input.matchIdentityVerification?.({
        eventId: String(event.id || ''),
        name,
        idType: normalizedIdentity.idType,
        idNumber: normalizedIdentity.idNumber,
      }) || undefined;
      if (!identityVerification) {
        throw new ExhibitorSubmissionError(409, `${name} 的身份证信息尚未通过核验`);
      }
    }
    return {
      name,
      phone,
      phoneCode: boundedText(raw.phoneCode, 10),
      idType: normalizedIdentity.idType,
      idNumber: normalizedIdentity.idNumber,
      role: boundedText(raw.role || '随行人员', 60),
      ...(identityVerification ? { identityVerification } : {}),
    };
  });

  const badgeNumbers = allocateExhibitorBadgeNumbers(mySignees, exhibitor.boothNumber, normalized.length);
  const addedSignees = normalized.map((attendee, index) => ({
    id: createId(),
    eventId: event.id,
    exhibitorId: exhibitor.id,
    badgeNumber: badgeNumbers[index],
    ...attendee,
    status: 'pending',
  }));
  state.signees = [...otherSignees, ...mySignees, ...addedSignees];
  return { addedCount: addedSignees.length, addedSignees };
}
