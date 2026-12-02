import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  canDeleteEventWithExhibitors,
  canDeleteExhibitorInUi,
  exhibitorCreatorTone,
} from './exhibitorOwnershipUi.js';
import * as ownershipUi from './exhibitorOwnershipUi.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const eventsSource = fs.readFileSync(path.join(here, 'pages/Events.tsx'), 'utf8');

describe('exhibitor ownership presentation', () => {
  const creator = { userId: 'user-a', role: 'event_admin', permissions: ['events'] };
  const other = { userId: 'user-b', role: 'event_admin', permissions: ['events'] };

  it('matches the server creator and super-administrator role rule', () => {
    const exhibitor = { createdByUserId: 'user-a' };
    assert.equal(canDeleteExhibitorInUi(creator, exhibitor), true);
    assert.equal(canDeleteExhibitorInUi(other, exhibitor), false);
    assert.equal(canDeleteExhibitorInUi({ userId: 'admin', role: 'super_admin', permissions: ['all'] }, exhibitor), true);
    assert.equal(canDeleteExhibitorInUi({ userId: 'expanded', role: 'super_admin', permissions: ['events', 'settings', 'users'] }, exhibitor), true);
    assert.equal(canDeleteExhibitorInUi(creator, {}), false);
  });

  it('prevents a containing event from becoming a deletion bypass', () => {
    assert.equal(canDeleteEventWithExhibitors(creator, [
      { createdByUserId: 'user-a' },
      { createdByUserId: 'user-a' },
    ]), true);
    assert.equal(canDeleteEventWithExhibitors(creator, [
      { createdByUserId: 'user-a' },
      { createdByUserId: 'user-b' },
    ]), false);
  });

  it('stamps optimistic creator metadata and explains foreign delete restrictions', () => {
    assert.match(eventsSource, /createdByUserId:\s*isNew\s*\?\s*currentUserId/);
    assert.match(eventsSource, /createdByName:\s*isNew\s*\?\s*currentUserName/);
    assert.match(eventsSource, /仅创建人可删除/);
    assert.match(eventsSource, /canDeleteExhibitorInUi/);
    assert.match(eventsSource, /canDeleteEventWithExhibitors/);
  });

  it('shows the stored creator name as the exhibitor source', () => {
    const formatter = (ownershipUi as { exhibitorCreatorLabel?: (exhibitor: { createdByName?: unknown }) => string }).exhibitorCreatorLabel;
    assert.equal(typeof formatter, 'function');
    assert.equal(formatter?.({ createdByName: '  招商甲  ' }), '招商甲');
  });

  it('explains when legacy exhibitor source metadata is unavailable', () => {
    const formatter = (ownershipUi as { exhibitorCreatorLabel?: (exhibitor: { createdByName?: unknown }) => string }).exhibitorCreatorLabel;
    assert.equal(typeof formatter, 'function');
    assert.equal(formatter?.({}), '历史数据（未记录）');
  });

  it('assigns one stable source color from the creator id even when the display name changes', () => {
    const original = exhibitorCreatorTone({ createdByUserId: 'user-a', createdByName: '招商甲' });
    const renamed = exhibitorCreatorTone({ createdByUserId: 'user-a', createdByName: '改名后的招商甲' });
    const fallbackName = exhibitorCreatorTone({ createdByName: '  招商乙  ' });
    const normalizedFallbackName = exhibitorCreatorTone({ createdByName: '招商乙' });

    assert.deepEqual(original, renamed);
    assert.deepEqual(fallbackName, normalizedFallbackName);
  });

  it('uses a dedicated legacy tone and distributes account ids across the reviewed palette', () => {
    const legacy = exhibitorCreatorTone({});
    const toneKeys = new Set(
      Array.from({ length: 16 }, (_, index) => exhibitorCreatorTone({ createdByUserId: `user-${index}` }).key),
    );

    assert.equal(legacy.key, 'legacy');
    assert.match(legacy.containerClassName, /amber/);
    assert.ok(toneKeys.size >= 4, `expected visible palette diversity, got ${toneKeys.size} tones`);
  });

  it('applies the colored tone without using color as the source label', () => {
    assert.match(eventsSource, /const creatorTone = exhibitorCreatorTone\(exh\)/);
    assert.match(eventsSource, /creatorTone\.containerClassName/);
    assert.match(eventsSource, /creatorTone\.iconClassName/);
    assert.match(eventsSource, /creatorTone\.labelClassName/);
    assert.match(eventsSource, /creatorTone\.valueClassName/);
    assert.match(eventsSource, />来源帐号:<\/span>/);
    assert.match(eventsSource, /\{exhibitorCreatorLabel\(exh\)\}/);
  });

  it('renders the source account after the password status and before the detail panel', () => {
    const passwordStatusIndex = eventsSource.indexOf('>密码:</span>');
    const sourceAccountIndex = eventsSource.indexOf('title={`来源账号：${exhibitorCreatorLabel(exh)}`}');
    const detailPanelIndex = eventsSource.indexOf('<div className="grid grid-cols-1 gap-3 bg-slate-50/50');

    assert.notEqual(passwordStatusIndex, -1);
    assert.notEqual(sourceAccountIndex, -1);
    assert.notEqual(detailPanelIndex, -1);
    assert.ok(passwordStatusIndex < sourceAccountIndex);
    assert.ok(sourceAccountIndex < detailPanelIndex);
  });
});
