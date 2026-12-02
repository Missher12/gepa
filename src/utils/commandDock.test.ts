import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getPageSectionTitle, resolveCommandAction } from './commandDock';

describe('command dock navigation helpers', () => {
  it('matches Chinese and English command keywords to target module paths', () => {
    assert.equal(resolveCommandAction('扫码核销')?.path, '/scan');
    assert.equal(resolveCommandAction('新建活动')?.path, '/events');
    assert.equal(resolveCommandAction('登记管理')?.path, '/registrations');
    assert.equal(resolveCommandAction('展商发证')?.path, '/registrations');
    assert.equal(resolveCommandAction('vip')?.path, '/tickets');
    assert.equal(resolveCommandAction('签到')?.path, '/sign-in');
    assert.equal(resolveCommandAction('设置')?.path, '/settings');
    assert.equal(resolveCommandAction('   '), null);
    assert.equal(resolveCommandAction('不存在的命令xyz'), null);
  });

  it('maps workspace routes to concise Chinese top-bar titles', () => {
    assert.equal(getPageSectionTitle('/'), 'FFACG 总览');
    assert.equal(getPageSectionTitle('/events'), '活动管理');
    assert.equal(getPageSectionTitle('/registrations'), '登记管理');
    assert.equal(getPageSectionTitle('/sign-in'), '签到管理');
    assert.equal(getPageSectionTitle('/tickets'), '赠票管理');
    assert.equal(getPageSectionTitle('/scan'), '扫码核销');
    assert.equal(getPageSectionTitle('/settings'), '系统设置');
  });
});
