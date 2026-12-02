import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Event, Exhibitor, Signee } from '../store';
import {
  allocateNextBadgeNumber,
  buildExhibitorInviteMessage,
  buildExhibitorRegistrationUrl,
  canUpdateExhibitorQuota,
  generateUniqueBusinessPassword,
  maskSensitiveValue,
  resolveEffectiveLinkMode,
  resolveRegistrationStage,
  UNIFORM_AUTH_MISMATCH_ERROR,
  validateAttendeeBatchRows,
  verifyExhibitorSevenFields,
  verifySessionValidity,
} from './exhibitorRegistration';

const sampleExhibitor: Exhibitor = {
  id: 'exh-a01',
  boothNumber: 'A01',
  name: '星火动漫工作室',
  contactName: '张三',
  idType: 'idcard',
  idNumber: '440106199708120021',
  phoneCode: '+86',
  phone: '13800138000',
  maxAttendees: 10,
  badgeCategory: '展商证',
  linkMode: 'independent',
  businessPassword: 'XH92K4M8',
  passwordVersion: 1,
  disabled: false,
  revokedBadgeNumbers: [],
  hasSubmitted: true,
};

const sampleEvent: Event = {
  id: 'evt-gz-2026',
  title: '2026 FFACG 广州展',
  date: '2026-12-20',
  dateEnd: '2026-12-22',
  location: '广州保利世贸博览馆',
  defaultLinkMode: 'unified',
  registrationOpenAt: '2026-12-01T09:00',
  registrationDeadline: '2026-12-10T18:00',
  avatarOpenAt: '2026-12-12T09:00',
  badgeOpenAt: '2026-12-18T09:00',
  exhibitors: [
    sampleExhibitor,
    {
      ...sampleExhibitor,
      id: 'exh-b02',
      boothNumber: 'B02',
      name: '极光模型社',
      contactName: '李四',
      idNumber: '440105199611240034',
      phone: '13900139000',
      linkMode: 'inherit',
      businessPassword: 'JG77P3N5',
    },
  ],
};

describe('Exhibitor self-service registration engine (13 sections)', () => {
  it('generates unique 8-character readable business passwords', () => {
    const existing = new Set<string>(['XH92K4M8', 'JG77P3N5']);
    for (let i = 0; i < 30; i++) {
      const next = generateUniqueBusinessPassword(existing);
      assert.equal(next.length, 8);
      assert.equal(existing.has(next), false);
      assert.doesNotMatch(next, /[01IO]/);
      existing.add(next);
    }
  });

  it('allocates sequential badge numbers starting at -01 for primary contact and never reuses revoked numbers', () => {
    const primary = allocateNextBadgeNumber('A01', [], [], { isPrimaryContact: true });
    assert.equal(primary, 'A01-01');

    const second = allocateNextBadgeNumber('A01', ['A01-01'], []);
    assert.equal(second, 'A01-02');

    // Revoke A01-02; next must be A01-03, never A01-02
    const afterRevoke = allocateNextBadgeNumber('A01', ['A01-01'], ['A01-02']);
    assert.equal(afterRevoke, 'A01-03');

    // Even if A01-03 is active and A01-04 was revoked, next must skip to A01-05
    const skipMultiple = allocateNextBadgeNumber('A01', ['A01-01', 'A01-03'], ['A01-02', 'A01-04']);
    assert.equal(skipMultiple, 'A01-05');
  });

  it('prevents shrinking exhibitor quota below active registered count', () => {
    assert.equal(canUpdateExhibitorQuota(10, 4).ok, true);
    assert.equal(canUpdateExhibitorQuota(4, 4).ok, true);
    const rejected = canUpdateExhibitorQuota(3, 4);
    assert.equal(rejected.ok, false);
    assert.match(rejected.reason || '', /4/);
  });

  it('builds real external URLs for independent vs unified modes without leaking secrets and builds full invite messages', () => {
    assert.equal(resolveEffectiveLinkMode(sampleEvent, sampleExhibitor), 'independent');
    assert.equal(resolveEffectiveLinkMode(sampleEvent, sampleEvent.exhibitors[1]), 'unified');

    const independentUrl = buildExhibitorRegistrationUrl('https://expo.example.com', '/portal', sampleEvent, sampleExhibitor);
    assert.equal(independentUrl, 'https://expo.example.com/portal/evt-gz-2026?mode=independent&exh=exh-a01');
    assert.equal(independentUrl.includes(sampleExhibitor.businessPassword!), false);
    assert.equal(independentUrl.includes(sampleExhibitor.idNumber!), false);
    assert.equal(independentUrl.includes(sampleExhibitor.phone!), false);

    const unifiedUrl = buildExhibitorRegistrationUrl('https://expo.example.com', '/portal', sampleEvent, sampleEvent.exhibitors[1]);
    assert.equal(unifiedUrl, 'https://expo.example.com/portal/evt-gz-2026?mode=unified');

    const invite = buildExhibitorInviteMessage(sampleEvent, sampleExhibitor, independentUrl);
    assert.match(invite, /展位号：A01/);
    assert.match(invite, /展位名称：星火动漫工作室/);
    assert.match(invite, /证件登记名额：10人（含主要联系人）/);
    assert.match(invite, /登记截止时间：2026-12-10 18:00/);
    assert.match(invite, /商务密码：XH92K4M8/);
    assert.match(invite, /登记链接：https:\/\/expo\.example\.com\/portal\/evt-gz-2026\?mode=independent&exh=exh-a01/);
  });

  it('enforces strict 7-field exhibitor authentication with uniform mismatch errors and independent booth isolation', () => {
    const validInput = {
      boothNumber: 'A01',
      name: '星火动漫工作室',
      contactName: '张三',
      idType: 'idcard' as const,
      idNumber: '440106199708120021',
      phoneCode: '+86',
      phone: '13800138000',
      businessPassword: 'XH92K4M8',
    };

    const okUnified = verifyExhibitorSevenFields(validInput, sampleEvent);
    assert.equal(okUnified.ok, true);
    assert.equal(okUnified.exhibitor?.id, 'exh-a01');

    const okBound = verifyExhibitorSevenFields(validInput, sampleEvent, 'exh-a01');
    assert.equal(okBound.ok, true);

    // Cross-booth isolation: A01 credentials cannot open B02's independent link
    const crossBooth = verifyExhibitorSevenFields(validInput, sampleEvent, 'exh-b02');
    assert.equal(crossBooth.ok, false);
    assert.equal(crossBooth.error, UNIFORM_AUTH_MISMATCH_ERROR);

    // Wrong password and wrong contact name produce the exact same uniform error
    const badPwd = verifyExhibitorSevenFields({ ...validInput, businessPassword: 'WRONG123' }, sampleEvent);
    const badName = verifyExhibitorSevenFields({ ...validInput, contactName: '王五' }, sampleEvent);
    assert.equal(badPwd.ok, false);
    assert.equal(badName.ok, false);
    assert.equal(badPwd.error, UNIFORM_AUTH_MISMATCH_ERROR);
    assert.equal(badName.error, UNIFORM_AUTH_MISMATCH_ERROR);
  });

  it('automatically transitions portal stages by configured timestamps on the same URL', () => {
    assert.equal(resolveRegistrationStage(sampleEvent, new Date('2026-11-30T10:00:00')).key, 'before_open');
    const regStage = resolveRegistrationStage(sampleEvent, new Date('2026-12-05T10:00:00'));
    assert.equal(regStage.key, 'registration');
    assert.equal(regStage.canEditRoster, true);
    assert.equal(regStage.canUploadAvatar, false);

    const closedStage = resolveRegistrationStage(sampleEvent, new Date('2026-12-11T10:00:00'));
    assert.equal(closedStage.key, 'registration_closed');
    assert.equal(closedStage.canEditRoster, false);
    assert.equal(closedStage.isReadOnly, true);

    const avatarStage = resolveRegistrationStage(sampleEvent, new Date('2026-12-13T10:00:00'));
    assert.equal(avatarStage.key, 'avatar_upload');
    assert.equal(avatarStage.canEditRoster, false);
    assert.equal(avatarStage.canUploadAvatar, true);

    const badgeStage = resolveRegistrationStage(sampleEvent, new Date('2026-12-19T10:00:00'));
    assert.equal(badgeStage.key, 'badge_pickup');
    assert.equal(badgeStage.canViewBadge, true);
    assert.equal(badgeStage.canEditRoster, false);
  });

  it('invalidates active exhibitor sessions immediately upon password reset or entry disable', () => {
    const session = {
      eventId: 'evt-gz-2026',
      exhibitorId: 'exh-a01',
      passwordVersion: 1,
      issuedAt: Date.now(),
      storageMode: 'local_preview' as const,
    };

    assert.equal(verifySessionValidity(session, sampleEvent, 'exh-a01').valid, true);

    // Reset password increments passwordVersion
    const resetEvent: Event = {
      ...sampleEvent,
      exhibitors: sampleEvent.exhibitors.map((e) =>
        e.id === 'exh-a01' ? { ...e, passwordVersion: 2, businessPassword: 'NEW88888' } : e,
      ),
    };
    const afterReset = verifySessionValidity(session, resetEvent, 'exh-a01');
    assert.equal(afterReset.valid, false);
    assert.match(afterReset.reason || '', /重置/);

    // Disable exhibitor
    const disabledEvent: Event = {
      ...sampleEvent,
      exhibitors: sampleEvent.exhibitors.map((e) =>
        e.id === 'exh-a01' ? { ...e, disabled: true } : e,
      ),
    };
    const afterDisable = verifySessionValidity(session, disabledEvent, 'exh-a01');
    assert.equal(afterDisable.valid, false);
    assert.match(afterDisable.reason || '', /停用/);
  });

  it('validates batch attendee imports for required fields, formats, duplicates, and remaining quota', () => {
    const existing: Pick<Signee, 'idNumber' | 'phone' | 'phoneCode'>[] = [
      { idNumber: '440106199708120021', phoneCode: '+86', phone: '13800138000' },
    ];

    const result = validateAttendeeBatchRows(
      [
        { rowIndex: 2, name: '李明', idType: 'idcard', idNumber: '440106199605180012', phoneCode: '+86', phone: '13800138111', role: '展位接待' },
        { rowIndex: 3, name: '重复证件', idType: 'idcard', idNumber: '440106199708120021', phoneCode: '+86', phone: '13800138222', role: '执行' },
        { rowIndex: 4, name: '格式错误', idType: 'idcard', idNumber: '12345', phoneCode: '+86', phone: '123', role: '执行' },
        { rowIndex: 5, name: '超额人员', idType: 'passport', idNumber: 'E12345678', phoneCode: '+81', phone: '9012345678', role: '翻译' },
      ],
      existing,
      1, // Only 1 remaining quota slot
    );

    assert.equal(result.validRows.length, 1);
    assert.equal(result.validRows[0].name, '李明');
    assert.equal(result.invalidCount, 3);
    assert.equal(result.overflowCount, 1);
    assert.equal(result.items[1].valid, false);
    assert.equal(result.items[2].valid, false);
    assert.equal(result.items[3].valid, false);
  });

  it('masks sensitive values safely for default list display', () => {
    assert.equal(maskSensitiveValue('13800138000', 'phone'), '138****8000');
    assert.equal(maskSensitiveValue('440106199708120021', 'id'), '4401**********0021');
    assert.equal(maskSensitiveValue('XH92K4M8', 'password'), 'XH•••••8');
  });
});
