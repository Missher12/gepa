import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Event, Signee, TicketRecord, VerifyRecord } from '../store';
import {
  buildChannelDistribution,
  buildEventProgressItems,
  buildHourlyTrafficSeries,
  buildSevenDayTrafficSeries,
  computeDashboardSummary,
  filterDashboardScope,
  findPeakTrafficPoint,
} from './dashboardMetrics';

const sampleEvents: Event[] = [
  {
    id: 'evt-1',
    title: 'FFACG 广州国际动漫展',
    date: '2026-12-01',
    dateEnd: '2026-12-03',
    location: '保利世贸博览馆',
    exhibitors: [
      { id: 'exh-1', name: '星穹文创', hasSubmitted: true },
      { id: 'exh-2', name: '幻梦工坊', hasSubmitted: true },
    ],
  },
  {
    id: 'evt-2',
    title: '华南独立游戏发布会',
    date: '2026-12-05',
    location: '琶洲灵感中心',
    exhibitors: [{ id: 'exh-3', name: '像素实验室', hasSubmitted: false }],
  },
];

const sampleSignees: Signee[] = [
  { id: 's-1', eventId: 'evt-1', name: '林知夏', phone: '13800138001', role: '展商负责人', status: 'signed_in' },
  { id: 's-2', eventId: 'evt-1', name: '陈思远', phone: '13800138002', role: '工作人员', status: 'pending' },
  { id: 's-3', eventId: 'evt-2', name: '周明轩', phone: '13800138003', role: '嘉宾', status: 'signed_in' },
];

const sampleTickets: TicketRecord[] = [
  { id: 't-1', eventId: 'evt-1', name: '苏晚晴', phone: '13900139001', idNumber: '440101199801011234', entryMode: 'single', entryDate: '2026-12-01', status: 'entered', addedAt: '2026-12-01T08:00:00Z' },
  { id: 't-2', eventId: 'evt-1', name: '陆景行', phone: '13900139002', idNumber: '440101199605051234', entryMode: 'multiple', entryDate: '2026-12-01', status: 'pending', addedAt: '2026-12-01T09:00:00Z' },
];

describe('dashboard real-time metrics engine', () => {
  it('computes accurate KPI totals and rates across events or a single event scope', () => {
    const now = new Date('2026-12-01T14:30:00Z');
    const records: VerifyRecord[] = [
      { id: 'v-1', eventId: 'evt-1', name: '林知夏', identityInfo: '13800138001', type: '展商证', mode: '扫码核销', status: 'success', time: '2026-12-01T13:15:00Z' },
      { id: 'v-2', eventId: 'evt-1', name: '苏晚晴', identityInfo: '13900139001', type: 'VIP 赠票', mode: '扫码核销', status: 'success', time: '2026-12-01T14:05:00Z' },
      { id: 'v-3', eventId: 'evt-1', name: '重复入场', identityInfo: '13900139009', type: 'VIP 赠票', mode: '扫码核销', status: 'failed', time: '2026-12-01T14:10:00Z' },
      { id: 'v-4', eventId: 'evt-2', name: '周明轩', identityInfo: '13800138003', type: '嘉宾证', mode: '快速核销', status: 'success', time: '2026-11-30T10:00:00Z' },
    ];

    const allScope = filterDashboardScope(sampleEvents, sampleSignees, sampleTickets, records, '');
    const allSummary = computeDashboardSummary(allScope.events, allScope.signees, allScope.tickets, allScope.verifyRecords);
    assert.equal(allSummary.totalEvents, 2);
    assert.equal(allSummary.totalExhibitors, 3);
    assert.equal(allSummary.signedInCount, 2);
    assert.equal(allSummary.signInRate, 67);
    assert.equal(allSummary.enteredTickets, 1);
    assert.equal(allSummary.pendingTickets, 1);
    assert.equal(allSummary.verifiedCount, 3);
    assert.equal(allSummary.failedCount, 1);
    assert.equal(allSummary.verifyRate, 75);

    const evt1Scope = filterDashboardScope(sampleEvents, sampleSignees, sampleTickets, records, 'evt-1');
    const evt1Summary = computeDashboardSummary(evt1Scope.events, evt1Scope.signees, evt1Scope.tickets, evt1Scope.verifyRecords);
    assert.equal(evt1Summary.totalEvents, 1);
    assert.equal(evt1Summary.totalSignees, 2);
    assert.equal(evt1Summary.signedInCount, 1);
    assert.equal(evt1Summary.signInRate, 50);

    const hourly = buildHourlyTrafficSeries(evt1Scope.verifyRecords, now, 6);
    assert.equal(hourly.length, 6);
    assert.equal(hourly[hourly.length - 1].verified, 1);
    assert.equal(hourly[hourly.length - 1].failed, 1);
    assert.equal(hourly[hourly.length - 1].total, 2);

    const peak = findPeakTrafficPoint(hourly);
    assert.equal(peak?.total, 2);

    const sevenDay = buildSevenDayTrafficSeries(sampleEvents, records, now);
    assert.equal(sevenDay.length, 7);
    assert.equal(sevenDay.reduce((sum, item) => sum + item.total, 0), 4);

    const progress = buildEventProgressItems(sampleEvents, sampleSignees);
    assert.equal(progress[0].progressPercent, 50);
    assert.equal(progress[1].progressPercent, 100);

    const distribution = buildChannelDistribution(records, sampleSignees, sampleTickets);
    assert.equal(distribution.length, 4);
    assert.equal(distribution.reduce((sum, item) => sum + item.count, 0), 4);
    assert.equal(distribution[0].percent, 25);
  });
});
