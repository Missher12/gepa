import {
  COUNTRY_CODES,
  ID_LABELS,
  ID_REGEX,
  type Event,
  type Exhibitor,
  type ExhibitorLinkMode,
  type IDType,
  type Signee,
} from '../store';

export type RegistrationStageKey =
  | 'before_open'
  | 'registration'
  | 'registration_closed'
  | 'avatar_upload'
  | 'badge_pickup';

export interface RegistrationStageInfo {
  key: RegistrationStageKey;
  label: string;
  description: string;
  canEditRoster: boolean;
  canUploadAvatar: boolean;
  canViewBadge: boolean;
  isReadOnly: boolean;
}

export interface ExhibitorSevenFieldInput {
  boothNumber: string;
  name: string;
  contactName: string;
  idType: IDType;
  idNumber: string;
  phoneCode: string;
  phone: string;
  businessPassword: string;
}

export interface VerificationResult {
  ok: boolean;
  exhibitor?: Exhibitor;
  error?: string;
}

export interface AttendeeDraftRow {
  rowIndex: number;
  name: string;
  idType: IDType;
  idNumber: string;
  phoneCode: string;
  phone: string;
  role: string;
}

export interface AttendeeBatchValidationItem {
  row: AttendeeDraftRow;
  valid: boolean;
  errors: string[];
}

export interface AttendeeBatchValidationResult {
  items: AttendeeBatchValidationItem[];
  validRows: AttendeeDraftRow[];
  invalidCount: number;
  overflowCount: number;
}

export interface ExhibitorPortalSession {
  eventId: string;
  exhibitorId: string;
  passwordVersion: number;
  issuedAt: number;
  storageMode: 'local_preview' | 'server_synced';
}

export const UNIFORM_AUTH_MISMATCH_ERROR =
  '资料不匹配，请核对展位信息、联系人证件、手机号与商务密码后重试';

export const BADGE_CATEGORY_OPTIONS = [
  '展商证',
  '特邀展商证',
  '工作证',
  '媒体证',
  '演职人员证',
];

const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomInt(max: number): number {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/**
 * Generates an 8-character non-ambiguous business password guaranteed unique
 * against all existing passwords.
 */
export function generateUniqueBusinessPassword(existingPasswords: Iterable<string> = []): string {
  const taken = new Set<string>();
  for (const pwd of existingPasswords) {
    if (pwd) taken.add(pwd.trim().toUpperCase());
  }

  for (let attempt = 0; attempt < 128; attempt++) {
    let candidate = '';
    for (let i = 0; i < 8; i++) {
      candidate += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)];
    }
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
  // Fallback deterministic suffix if ever exhausted
  return `EX${Date.now().toString(36).slice(-6).toUpperCase()}`;
}

export function getExhibitorPassword(exhibitor: Exhibitor): string {
  return (exhibitor.businessPassword || exhibitor.password || '').trim();
}

export function resolveEffectiveLinkMode(event: Event, exhibitor?: Exhibitor | null): ExhibitorLinkMode {
  if (exhibitor?.linkMode && exhibitor.linkMode !== 'inherit') {
    return exhibitor.linkMode;
  }
  if (event.defaultLinkMode) {
    return event.defaultLinkMode;
  }
  return event.businessPassword ? 'unified' : 'independent';
}

/**
 * Builds a real external registration URL strictly bound to eventId (and exhibitorId for independent mode).
 * Never places passwords, ID numbers, or phone numbers in the URL.
 */
export function buildExhibitorRegistrationUrl(
  origin: string,
  portalPath: string,
  event: Event,
  exhibitor?: Exhibitor | null,
): string {
  const normalizedOrigin = origin.replace(/\/+$/, '');
  const normalizedPath = portalPath.startsWith('/') ? portalPath.replace(/\/+$/, '') : `/${portalPath.replace(/\/+$/, '')}`;
  const mode = resolveEffectiveLinkMode(event, exhibitor);
  if (mode === 'independent' && exhibitor) {
    return `${normalizedOrigin}${normalizedPath}/${encodeURIComponent(event.id)}?mode=independent&exh=${encodeURIComponent(exhibitor.id)}`;
  }
  return `${normalizedOrigin}${normalizedPath}/${encodeURIComponent(event.id)}?mode=unified`;
}

export function formatDeadlineDisplay(event: Event): string {
  if (event.registrationDeadline) {
    return event.registrationDeadline.replace('T', ' ');
  }
  return `${event.date || '待定'} 18:00`;
}

export function buildExhibitorInviteMessage(
  event: Event,
  exhibitor: Exhibitor,
  registrationUrl: string,
): string {
  const quota = Math.max(1, exhibitor.maxAttendees || 1);
  const pwd = getExhibitorPassword(exhibitor) || '（请联系管理员获取）';
  const deadline = formatDeadlineDisplay(event);
  return [
    `展位号：${exhibitor.boothNumber || '待定'}`,
    `展位名称：${exhibitor.name}`,
    `证件登记名额：${quota}人（含主要联系人）`,
    `登记截止时间：${deadline}`,
    `商务密码：${pwd}`,
    `登记链接：${registrationUrl}`,
    `请在截止时间前完成所有人员的资料登记。`,
  ].join('\n');
}

/**
 * Allocates the next badge number `{booth}-01`, `{booth}-02`...
 * Permanently skips both currently active numbers and any previously revoked numbers.
 */
export function allocateNextBadgeNumber(
  boothNumber: string,
  activeBadgeNumbers: Iterable<string | undefined>,
  revokedBadgeNumbers: Iterable<string> = [],
  options?: { isPrimaryContact?: boolean },
): string {
  const prefix = (boothNumber || 'B01').trim().toUpperCase();
  const blocked = new Set<string>();
  const usedSeqs = new Set<number>();

  const collect = (code: string | undefined) => {
    if (!code) return;
    const normalized = code.trim().toUpperCase();
    blocked.add(normalized);
    if (normalized.startsWith(`${prefix}-`)) {
      const suffix = normalized.slice(prefix.length + 1);
      const parsed = Number.parseInt(suffix, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        usedSeqs.add(parsed);
      }
    }
  };

  for (const code of activeBadgeNumbers) collect(code);
  for (const code of revokedBadgeNumbers) collect(code);

  if (options?.isPrimaryContact) {
    const primaryCode = `${prefix}-01`;
    if (!blocked.has(primaryCode)) {
      return primaryCode;
    }
  }

  let seq = options?.isPrimaryContact ? 1 : 2;
  while (true) {
    const candidate = `${prefix}-${String(seq).padStart(2, '0')}`;
    if (!blocked.has(candidate) && !usedSeqs.has(seq)) {
      return candidate;
    }
    seq += 1;
  }
}

export function canUpdateExhibitorQuota(
  nextQuota: number,
  activeRegisteredCount: number,
): { ok: boolean; reason?: string } {
  if (!Number.isInteger(nextQuota) || nextQuota < 1) {
    return { ok: false, reason: '登记名额必须为大于等于 1 的整数' };
  }
  if (nextQuota < activeRegisteredCount) {
    return {
      ok: false,
      reason: `名额不得低于当前有效登记人数（${activeRegisteredCount} 人）`,
    };
  }
  return { ok: true };
}

function parseTimestamp(value?: string): number | null {
  if (!value) return null;
  const normalized = value.length === 10 ? `${value}T00:00:00` : value;
  const ts = new Date(normalized).getTime();
  return Number.isNaN(ts) ? null : ts;
}

/**
 * Automatically determines the current exhibitor portal stage from event time config.
 * Enforced in both domain logic and UI actions.
 */
export function resolveRegistrationStage(
  event: Event,
  now: Date = new Date(),
): RegistrationStageInfo {
  const nowTs = now.getTime();
  const openTs = parseTimestamp(event.registrationOpenAt);
  const deadlineTs = parseTimestamp(event.registrationDeadline);
  const avatarTs = parseTimestamp(event.avatarOpenAt);
  const badgeTs = parseTimestamp(event.badgeOpenAt);

  if (openTs !== null && nowTs < openTs) {
    return {
      key: 'before_open',
      label: '登记未开放',
      description: `展商登记将于 ${event.registrationOpenAt?.replace('T', ' ')} 开放，届时可登录填写人员资料。`,
      canEditRoster: false,
      canUploadAvatar: false,
      canViewBadge: false,
      isReadOnly: true,
    };
  }

  if (badgeTs !== null && nowTs >= badgeTs) {
    return {
      key: 'badge_pickup',
      label: '电子证件与领证阶段',
      description: '已进入领证开放阶段，可查看各成员电子证件及现场实体证件领取状态。',
      canEditRoster: false,
      canUploadAvatar: true,
      canViewBadge: true,
      isReadOnly: true,
    };
  }

  if (avatarTs !== null && nowTs >= avatarTs) {
    return {
      key: 'avatar_upload',
      label: '自拍头像补充阶段',
      description: '人员名单已锁定，请为每位已登记人员上传自拍头像，上传完成后将即时生成电子证件。',
      canEditRoster: false,
      canUploadAvatar: true,
      canViewBadge: true,
      isReadOnly: true,
    };
  }

  if (deadlineTs !== null && nowTs > deadlineTs) {
    return {
      key: 'registration_closed',
      label: '登记已截止',
      description: '人员资料登记已截止，当前名单为只读状态，等待头像补充通道开放。',
      canEditRoster: false,
      canUploadAvatar: false,
      canViewBadge: false,
      isReadOnly: true,
    };
  }

  return {
    key: 'registration',
    label: '人员资料登记中',
    description: '请在登记截止时间前完成所有展位人员资料填报或批量导入，第一阶段无需上传自拍照片。',
    canEditRoster: true,
    canUploadAvatar: false,
    canViewBadge: false,
    isReadOnly: false,
  };
}

export function maskSensitiveValue(value: string | undefined, kind: 'phone' | 'id' | 'password'): string {
  const raw = (value || '').trim();
  if (!raw) return '—';
  if (kind === 'password') {
    if (raw.length <= 2) return '••••';
    return `${raw.slice(0, 2)}${'•'.repeat(Math.max(4, raw.length - 3))}${raw.slice(-1)}`;
  }
  if (kind === 'phone') {
    if (raw.length < 7) return `${raw.slice(0, 2)}****`;
    return `${raw.slice(0, 3)}****${raw.slice(-4)}`;
  }
  if (raw.length <= 8) return `${raw.slice(0, 2)}****${raw.slice(-2)}`;
  return `${raw.slice(0, 4)}**********${raw.slice(-4)}`;
}

function normalizeStr(value: string | undefined): string {
  return (value || '').trim().toLowerCase();
}

/**
 * Verifies all 7 required exhibitor fields.
 * - Independent mode strictly checks against `boundExhibitorId` (cannot access other booths).
 * - Unified mode matches against exhibitors in the specified `event` only.
 * - Disabled exhibitors are rejected.
 * - Any mismatch returns a uniform error message without leaking which field failed.
 */
export function verifyExhibitorSevenFields(
  input: ExhibitorSevenFieldInput,
  event: Event,
  boundExhibitorId?: string | null,
): VerificationResult {
  const boothNorm = normalizeStr(input.boothNumber);
  const nameNorm = normalizeStr(input.name);
  const contactNorm = normalizeStr(input.contactName);
  const idNumNorm = normalizeStr(input.idNumber);
  const phoneCodeNorm = (input.phoneCode || '+86').trim();
  const phoneNorm = (input.phone || '').replace(/\s+/g, '').trim();
  const pwdInput = (input.businessPassword || '').trim();

  if (!boothNorm || !nameNorm || !contactNorm || !idNumNorm || !phoneNorm || !pwdInput) {
    return { ok: false, error: UNIFORM_AUTH_MISMATCH_ERROR };
  }

  const candidates = boundExhibitorId
    ? event.exhibitors.filter((item) => item.id === boundExhibitorId)
    : event.exhibitors;

  if (candidates.length === 0) {
    return { ok: false, error: UNIFORM_AUTH_MISMATCH_ERROR };
  }

  for (const exh of candidates) {
    if (exh.disabled) {
      if (boundExhibitorId) {
        return { ok: false, error: '该展商登记入口已停用，请联系主办方管理员' };
      }
      continue;
    }

    const exhPwd = getExhibitorPassword(exh);
    const matches =
      normalizeStr(exh.boothNumber) === boothNorm
      && normalizeStr(exh.name) === nameNorm
      && normalizeStr(exh.contactName) === contactNorm
      && (exh.idType || 'idcard') === input.idType
      && normalizeStr(exh.idNumber) === idNumNorm
      && (exh.phoneCode || '+86').trim() === phoneCodeNorm
      && (exh.phone || '').replace(/\s+/g, '').trim() === phoneNorm
      && exhPwd !== ''
      && exhPwd.toUpperCase() === pwdInput.toUpperCase();

    if (matches) {
      return { ok: true, exhibitor: exh };
    }
  }

  // Check if a disabled exhibitor matched in unified mode so we give clear disabled message only after exact match
  for (const exh of candidates) {
    if (!exh.disabled) continue;
    const exhPwd = getExhibitorPassword(exh);
    const matches =
      normalizeStr(exh.boothNumber) === boothNorm
      && normalizeStr(exh.name) === nameNorm
      && normalizeStr(exh.contactName) === contactNorm
      && (exh.idType || 'idcard') === input.idType
      && normalizeStr(exh.idNumber) === idNumNorm
      && (exh.phoneCode || '+86').trim() === phoneCodeNorm
      && (exh.phone || '').replace(/\s+/g, '').trim() === phoneNorm
      && exhPwd !== ''
      && exhPwd.toUpperCase() === pwdInput.toUpperCase();
    if (matches) {
      return { ok: false, error: '该展商登记入口已停用，请联系主办方管理员' };
    }
  }

  return { ok: false, error: UNIFORM_AUTH_MISMATCH_ERROR };
}

export function verifySessionValidity(
  session: ExhibitorPortalSession | null,
  event: Event | undefined,
  boundExhibitorId?: string | null,
): { valid: boolean; exhibitor?: Exhibitor; reason?: string } {
  if (!session || !event || session.eventId !== event.id) {
    return { valid: false, reason: '会话无效或已切换活动' };
  }
  if (boundExhibitorId && session.exhibitorId !== boundExhibitorId) {
    return { valid: false, reason: '当前链接仅限访问指定展商空间' };
  }
  const exhibitor = event.exhibitors.find((item) => item.id === session.exhibitorId);
  if (!exhibitor) {
    return { valid: false, reason: '展商档案不存在' };
  }
  if (exhibitor.disabled) {
    return { valid: false, reason: '该展商登记入口已被管理员停用，请重新联系主办方' };
  }
  const currentVersion = exhibitor.passwordVersion || 1;
  if (session.passwordVersion !== currentVersion) {
    return { valid: false, reason: '商务密码已重置，请使用新密码重新验证' };
  }
  return { valid: true, exhibitor };
}

export function parseIdTypeLabel(raw: string): IDType | null {
  const val = raw.trim().toLowerCase();
  if (!val || val === '身份证' || val === '居民身份证' || val === 'idcard') return 'idcard';
  if (val === '护照' || val === 'passport') return 'passport';
  if (
    val === '港澳台通行证'
    || val === '港澳通行证'
    || val === '台湾通行证'
    || val === '港澳台相关证件'
    || val === 'hk_macau_taiwan'
  ) {
    return 'hk_macau_taiwan';
  }
  return null;
}

export function validatePhoneWithCode(phoneCode: string, phone: string): boolean {
  const cleanPhone = phone.replace(/\s+/g, '').trim();
  const entry = COUNTRY_CODES.find((c) => c.code === phoneCode) || COUNTRY_CODES[COUNTRY_CODES.length - 1];
  return entry.regex.test(cleanPhone);
}

/**
 * Validates batch-imported attendee rows against required fields, ID format,
 * international phone format, duplicates (both existing roster and within batch),
 * and remaining quota.
 */
export function validateAttendeeBatchRows(
  rows: AttendeeDraftRow[],
  existingSignees: Pick<Signee, 'idNumber' | 'phone' | 'phoneCode'>[],
  remainingQuota: number,
): AttendeeBatchValidationResult {
  const existingIds = new Set(
    existingSignees.map((s) => (s.idNumber || '').trim().toUpperCase()).filter(Boolean),
  );
  const existingPhones = new Set(
    existingSignees.map((s) => `${(s.phoneCode || '+86').trim()}-${(s.phone || '').replace(/\s+/g, '').trim()}`),
  );

  const seenBatchIds = new Set<string>();
  const seenBatchPhones = new Set<string>();
  const validRows: AttendeeDraftRow[] = [];
  let invalidCount = 0;
  let overflowCount = 0;

  const items: AttendeeBatchValidationItem[] = rows.map((row) => {
    const errors: string[] = [];
    const name = row.name.trim();
    const idNumber = row.idNumber.trim().toUpperCase();
    const phoneCode = (row.phoneCode || '+86').trim();
    const phone = row.phone.replace(/\s+/g, '').trim();

    if (!name) errors.push('姓名不能为空');
    if (!idNumber) {
      errors.push('证件号码不能为空');
    } else if (!ID_REGEX[row.idType].test(idNumber)) {
      errors.push(`${ID_LABELS[row.idType]}格式不正确`);
    }
    if (!phone) {
      errors.push('联系电话不能为空');
    } else if (!validatePhoneWithCode(phoneCode, phone)) {
      errors.push('联系电话格式与区号不匹配');
    }

    const phoneKey = `${phoneCode}-${phone}`;
    if (idNumber && existingIds.has(idNumber)) {
      errors.push('证件号码已存在于当前名单中');
    } else if (idNumber && seenBatchIds.has(idNumber)) {
      errors.push('导入表格内存在重复证件号码');
    }

    if (phone && existingPhones.has(phoneKey)) {
      errors.push('联系电话已存在于当前名单中');
    } else if (phone && seenBatchPhones.has(phoneKey)) {
      errors.push('导入表格内存在重复联系电话');
    }

    if (errors.length === 0) {
      if (validRows.length >= remainingQuota) {
        errors.push(`超出剩余登记名额（剩余 ${Math.max(0, remainingQuota)} 人）`);
        overflowCount += 1;
      } else {
        seenBatchIds.add(idNumber);
        seenBatchPhones.add(phoneKey);
        validRows.push({
          ...row,
          name,
          idNumber,
          phoneCode,
          phone,
          role: row.role.trim() || '展位工作人员',
        });
      }
    }

    if (errors.length > 0) {
      invalidCount += 1;
    }

    return {
      row: { ...row, name, idNumber, phoneCode, phone },
      valid: errors.length === 0,
      errors,
    };
  });

  return {
    items,
    validRows,
    invalidCount,
    overflowCount,
  };
}

export const ATTENDEE_TEMPLATE_ROWS: string[][] = [
  ['姓名', '证件类型', '证件号码', '国际区号', '联系电话', '岗位/角色'],
  ['李明', '身份证', '440106199605180012', '+86', '13800138111', '展位接待'],
  ['陈嘉文', '港澳台通行证', 'H1234567890', '+852', '91234567', '现场执行'],
  ['Kenji Sato', '护照', 'E12345678', '+81', '9012345678', '技术支持'],
];
