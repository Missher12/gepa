import type { Event, Signee, TicketRecord, VerifyRecord } from '../store';

export interface DemoPreviewDataset {
  events: Event[];
  signees: Signee[];
  tickets: TicketRecord[];
  verifyRecords: VerifyRecord[];
}

function formatDateOffset(base: Date, dayOffset: number) {
  const date = new Date(base);
  date.setDate(date.getDate() + dayOffset);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function createDemoPreviewDataset(referenceNow: Date = new Date()): DemoPreviewDataset {
  const today = formatDateOffset(referenceNow, 0);
  const inTwoDays = formatDateOffset(referenceNow, 2);
  const inFiveDays = formatDateOffset(referenceNow, 5);
  const inSevenDays = formatDateOffset(referenceNow, 7);
  const inTenDays = formatDateOffset(referenceNow, 10);
  const inTwelveDays = formatDateOffset(referenceNow, 12);
  const inFifteenDays = formatDateOffset(referenceNow, 15);

  const minusFiveDays = formatDateOffset(referenceNow, -5);
  const inThreeDays = formatDateOffset(referenceNow, 3);
  const inFourDays = formatDateOffset(referenceNow, 4);
  const inSixDays = formatDateOffset(referenceNow, 6);
  const inEightDays = formatDateOffset(referenceNow, 8);
  const inNineDays = formatDateOffset(referenceNow, 9);
  const inThirteenDays = formatDateOffset(referenceNow, 13);
  const inFourteenDays = formatDateOffset(referenceNow, 14);

  const events: Event[] = [
    {
      id: 'evt-ffacg-2026',
      title: '2026 FFACG 广州国际动漫游戏展',
      date: today,
      dateEnd: inTwoDays,
      location: '广州保利世贸博览馆 1-4 号馆',
      businessPassword: 'FFACG2026',
      defaultLinkMode: 'independent',
      registrationOpenAt: `${minusFiveDays}T09:00`,
      registrationDeadline: `${inThreeDays}T18:00`,
      avatarOpenAt: `${inFourDays}T09:00`,
      badgeOpenAt: `${inSixDays}T09:00`,
      identityVerificationEnabled: false,
      exhibitors: [
        {
          id: 'exh-01',
          name: '星穹文创工作室',
          boothNumber: 'A102',
          type: '特装展商',
          badgeCategory: '展商证',
          linkMode: 'independent',
          contactName: '林知夏',
          phoneCode: '+86',
          phone: '13800138001',
          idType: 'idcard',
          idNumber: '440106199708120021',
          businessPassword: 'XQ82K9M4',
          passwordVersion: 1,
          disabled: false,
          revokedBadgeNumbers: [],
          hasSubmitted: true,
          maxAttendees: 12,
        },
        {
          id: 'exh-02',
          name: '幻梦次元互动',
          boothNumber: 'A208',
          type: '特装展商',
          badgeCategory: '展商证',
          linkMode: 'independent',
          contactName: '沈砚辞',
          phoneCode: '+86',
          phone: '13800138002',
          idType: 'idcard',
          idNumber: '440105199611240034',
          businessPassword: 'HM74P3W9',
          passwordVersion: 1,
          disabled: false,
          revokedBadgeNumbers: [],
          hasSubmitted: true,
          maxAttendees: 10,
        },
        {
          id: 'exh-03',
          name: '极光周边工坊',
          boothNumber: 'B115',
          type: '标准展商',
          badgeCategory: '展商证',
          linkMode: 'unified',
          contactName: '顾清欢',
          phoneCode: '+86',
          phone: '13800138003',
          idType: 'idcard',
          idNumber: '440103199807150056',
          businessPassword: 'JG65N8R2',
          passwordVersion: 1,
          disabled: false,
          revokedBadgeNumbers: [],
          hasSubmitted: true,
          maxAttendees: 6,
        },
        {
          id: 'exh-04',
          name: '像素视界科技',
          boothNumber: 'C032',
          type: '硬件伙伴',
          badgeCategory: '工作证',
          linkMode: 'inherit',
          contactName: '陈思远',
          phoneCode: '+86',
          phone: '13800138004',
          idType: 'idcard',
          idNumber: '440106199409300091',
          businessPassword: 'XS93V6T5',
          passwordVersion: 1,
          disabled: false,
          revokedBadgeNumbers: [],
          hasSubmitted: false,
          maxAttendees: 8,
        },
      ],
    },
    {
      id: 'evt-creator-summit',
      title: '华南数字内容创作者峰会',
      date: inFiveDays,
      dateEnd: inSevenDays,
      location: '琶洲灵感会展中心 3F',
      defaultLinkMode: 'unified',
      registrationOpenAt: `${minusFiveDays}T09:00`,
      registrationDeadline: `${formatDateOffset(referenceNow, -1)}T18:00`,
      avatarOpenAt: `${today}T00:00`,
      badgeOpenAt: `${inFourDays}T09:00`,
      identityVerificationEnabled: false,
      exhibitors: [
        {
          id: 'exh-05',
          name: '云起动画制片',
          boothNumber: 'S01',
          type: '特邀机构',
          badgeCategory: '特邀展商证',
          linkMode: 'unified',
          contactName: '周明轩',
          phoneCode: '+86',
          phone: '13800138005',
          idType: 'idcard',
          idNumber: '440111199305160013',
          businessPassword: 'YQ48D2K7',
          passwordVersion: 1,
          disabled: false,
          revokedBadgeNumbers: [],
          hasSubmitted: true,
          maxAttendees: 8,
        },
        {
          id: 'exh-06',
          name: '音律声优社',
          boothNumber: 'S08',
          type: '合作媒体',
          badgeCategory: '媒体证',
          linkMode: 'unified',
          contactName: '许嘉宁',
          phoneCode: '+86',
          phone: '13800138006',
          idType: 'idcard',
          idNumber: '440106199812030028',
          businessPassword: 'YL59F4M6',
          passwordVersion: 1,
          disabled: false,
          revokedBadgeNumbers: [],
          hasSubmitted: true,
          maxAttendees: 5,
        },
      ],
    },
    {
      id: 'evt-indie-carnival',
      title: '粤港澳独立游戏嘉年华',
      date: inTenDays,
      dateEnd: inTwelveDays,
      location: '南丰国际会展中心 L2',
      businessPassword: 'INDIE2026',
      defaultLinkMode: 'independent',
      registrationOpenAt: `${minusFiveDays}T09:00`,
      registrationDeadline: `${formatDateOffset(referenceNow, -3)}T18:00`,
      avatarOpenAt: `${formatDateOffset(referenceNow, -2)}T09:00`,
      badgeOpenAt: `${today}T00:00`,
      identityVerificationEnabled: false,
      exhibitors: [
        {
          id: 'exh-07',
          name: '白鲸独立游戏社',
          boothNumber: 'G12',
          type: '独立团队',
          badgeCategory: '展商证',
          linkMode: 'independent',
          contactName: '梁予安',
          phoneCode: '+86',
          phone: '13800138007',
          idType: 'idcard',
          idNumber: '440106199604170035',
          businessPassword: 'BJ37H9C4',
          passwordVersion: 1,
          disabled: false,
          revokedBadgeNumbers: [],
          hasSubmitted: true,
          maxAttendees: 6,
        },
        {
          id: 'exh-08',
          name: '镜面引擎实验室',
          boothNumber: 'G18',
          type: '技术展商',
          badgeCategory: '展商证',
          linkMode: 'independent',
          contactName: '何景深',
          phoneCode: '+86',
          phone: '13800138008',
          idType: 'idcard',
          idNumber: '440106199407210049',
          businessPassword: 'JM26L5X8',
          passwordVersion: 1,
          disabled: false,
          revokedBadgeNumbers: [],
          hasSubmitted: true,
          maxAttendees: 6,
        },
      ],
    },
    {
      id: 'evt-voice-gala',
      title: '次元音乐与声优盛典',
      date: inFifteenDays,
      dateEnd: inFifteenDays,
      location: '广州大剧院实验剧场',
      defaultLinkMode: 'independent',
      registrationOpenAt: `${inEightDays}T09:00`,
      registrationDeadline: `${inNineDays}T18:00`,
      avatarOpenAt: `${inThirteenDays}T09:00`,
      badgeOpenAt: `${inFourteenDays}T09:00`,
      identityVerificationEnabled: false,
      exhibitors: [
        {
          id: 'exh-09',
          name: '星海演艺制作',
          boothNumber: 'V01',
          type: '演出机构',
          badgeCategory: '演职人员证',
          linkMode: 'independent',
          contactName: '谢清川',
          phoneCode: '+86',
          phone: '13800138009',
          idType: 'idcard',
          idNumber: '440106199511120063',
          businessPassword: 'XH81Q7W3',
          passwordVersion: 1,
          disabled: false,
          revokedBadgeNumbers: [],
          hasSubmitted: true,
          maxAttendees: 10,
        },
      ],
    },
  ];

  const signees: Signee[] = [
    { id: 'sig-01', eventId: 'evt-ffacg-2026', exhibitorId: 'exh-01', badgeNumber: 'A102-01', isPrimaryContact: true, name: '林知夏', phoneCode: '+86', phone: '13800138001', idType: 'idcard', idNumber: '440106199708120021', photo: 'https://i.pravatar.cc/120?img=32', avatarUploadedAt: new Date(referenceNow.getTime() - 24 * 3600 * 1000).toISOString(), badgeClaimedAt: new Date(referenceNow.getTime() - 4 * 3600 * 1000).toISOString(), badgeClaimedBy: '超级管理员', role: '主要联系人', status: 'signed_in' },
    { id: 'sig-02', eventId: 'evt-ffacg-2026', exhibitorId: 'exh-01', badgeNumber: 'A102-02', isPrimaryContact: false, name: '陆景行', phoneCode: '+86', phone: '13800138011', idType: 'idcard', idNumber: '440106199503180019', photo: 'https://i.pravatar.cc/120?img=12', avatarUploadedAt: new Date(referenceNow.getTime() - 18 * 3600 * 1000).toISOString(), role: '现场执行', status: 'pending' },
    { id: 'sig-02b', eventId: 'evt-ffacg-2026', exhibitorId: 'exh-01', badgeNumber: 'A102-03', isPrimaryContact: false, name: '许知行', phoneCode: '+86', phone: '13800138018', idType: 'idcard', idNumber: '440106199805110027', role: '展台支持', status: 'pending' },
    { id: 'sig-03', eventId: 'evt-ffacg-2026', exhibitorId: 'exh-02', badgeNumber: 'A208-01', isPrimaryContact: true, name: '沈砚辞', phoneCode: '+86', phone: '13800138002', idType: 'idcard', idNumber: '440105199611240034', photo: 'https://i.pravatar.cc/120?img=15', avatarUploadedAt: new Date(referenceNow.getTime() - 22 * 3600 * 1000).toISOString(), badgeClaimedAt: new Date(referenceNow.getTime() - 3 * 3600 * 1000).toISOString(), badgeClaimedBy: '超级管理员', role: '主要联系人', status: 'signed_in' },
    { id: 'sig-04', eventId: 'evt-ffacg-2026', exhibitorId: 'exh-02', badgeNumber: 'A208-02', isPrimaryContact: false, name: '唐书瑶', phoneCode: '+86', phone: '13800138014', idType: 'idcard', idNumber: '440104199904090042', photo: 'https://i.pravatar.cc/120?img=47', avatarUploadedAt: new Date(referenceNow.getTime() - 16 * 3600 * 1000).toISOString(), badgeClaimedAt: new Date(referenceNow.getTime() - 2 * 3600 * 1000).toISOString(), badgeClaimedBy: '超级管理员', role: '展位接待', status: 'signed_in' },
    { id: 'sig-05', eventId: 'evt-ffacg-2026', exhibitorId: 'exh-03', badgeNumber: 'B115-01', isPrimaryContact: true, name: '顾清欢', phoneCode: '+86', phone: '13800138003', idType: 'idcard', idNumber: '440103199807150056', photo: 'https://i.pravatar.cc/120?img=44', avatarUploadedAt: new Date(referenceNow.getTime() - 20 * 3600 * 1000).toISOString(), badgeClaimedAt: new Date(referenceNow.getTime() - 2 * 3600 * 1000).toISOString(), badgeClaimedBy: '超级管理员', role: '主要联系人', status: 'signed_in' },
    { id: 'sig-06', eventId: 'evt-ffacg-2026', exhibitorId: 'exh-03', badgeNumber: 'B115-02', isPrimaryContact: false, name: '宋闻舟', phoneCode: '+86', phone: '13800138016', idType: 'idcard', idNumber: '440106199701220078', role: '物料支持', status: 'pending' },
    { id: 'sig-07', eventId: 'evt-ffacg-2026', exhibitorId: 'exh-04', badgeNumber: 'C032-01', isPrimaryContact: true, name: '陈思远', phoneCode: '+86', phone: '13800138004', idType: 'idcard', idNumber: '440106199409300091', role: '主要联系人', status: 'pending' },
    { id: 'sig-08', eventId: 'evt-creator-summit', exhibitorId: 'exh-05', badgeNumber: 'S01-01', isPrimaryContact: true, name: '周明轩', phoneCode: '+86', phone: '13800138005', idType: 'idcard', idNumber: '440111199305160013', photo: 'https://i.pravatar.cc/120?img=11', avatarUploadedAt: new Date(referenceNow.getTime() - 10 * 3600 * 1000).toISOString(), role: '主要联系人', status: 'signed_in' },
    { id: 'sig-09', eventId: 'evt-creator-summit', exhibitorId: 'exh-06', badgeNumber: 'S08-01', isPrimaryContact: true, name: '许嘉宁', phoneCode: '+86', phone: '13800138006', idType: 'idcard', idNumber: '440106199812030028', role: '主要联系人', status: 'pending' },
    { id: 'sig-10', eventId: 'evt-indie-carnival', exhibitorId: 'exh-07', badgeNumber: 'G12-01', isPrimaryContact: true, name: '梁予安', phoneCode: '+86', phone: '13800138007', idType: 'idcard', idNumber: '440106199604170035', photo: 'https://i.pravatar.cc/120?img=52', avatarUploadedAt: new Date(referenceNow.getTime() - 12 * 3600 * 1000).toISOString(), role: '主要联系人', status: 'signed_in' },
    { id: 'sig-11', eventId: 'evt-indie-carnival', exhibitorId: 'exh-08', badgeNumber: 'G18-01', isPrimaryContact: true, name: '何景深', phoneCode: '+86', phone: '13800138008', idType: 'idcard', idNumber: '440106199407210049', photo: 'https://i.pravatar.cc/120?img=59', avatarUploadedAt: new Date(referenceNow.getTime() - 8 * 3600 * 1000).toISOString(), role: '主要联系人', status: 'pending' },
    { id: 'sig-12', eventId: 'evt-voice-gala', exhibitorId: 'exh-09', badgeNumber: 'V01-01', isPrimaryContact: true, name: '谢清川', phoneCode: '+86', phone: '13800138009', idType: 'idcard', idNumber: '440106199511120063', role: '主要联系人', status: 'pending' },
  ];

  const tickets: TicketRecord[] = [
    { id: 'tkt-01', ticketNumber: 'Z202601', eventId: 'evt-ffacg-2026', name: '苏晚晴', phone: '13900139001', idType: 'idcard', idNumber: '440106199806110018', entryMode: 'multiple', entryDate: today, entryDateEnd: inTwoDays, status: 'entered', addedAt: new Date(referenceNow.getTime() - 3 * 3600 * 1000).toISOString() },
    { id: 'tkt-02', ticketNumber: 'Z202602', eventId: 'evt-ffacg-2026', name: '程既明', phone: '13900139002', idType: 'idcard', idNumber: '440105199509220031', entryMode: 'single', entryDate: today, status: 'entered', addedAt: new Date(referenceNow.getTime() - 2 * 3600 * 1000).toISOString() },
    { id: 'tkt-03', ticketNumber: 'Z202603', eventId: 'evt-ffacg-2026', name: '江映雪', phone: '13900139003', idType: 'idcard', idNumber: '440104199911080054', entryMode: 'multiple', entryDate: today, entryDateEnd: inTwoDays, status: 'entered', addedAt: new Date(referenceNow.getTime() - 90 * 60 * 1000).toISOString() },
    { id: 'tkt-04', ticketNumber: 'Z202604', eventId: 'evt-ffacg-2026', name: '温叙白', phone: '13900139004', idType: 'idcard', idNumber: '440103199702140067', entryMode: 'single', entryDate: today, status: 'pending', addedAt: new Date(referenceNow.getTime() - 50 * 60 * 1000).toISOString() },
    { id: 'tkt-05', ticketNumber: 'Z202605', eventId: 'evt-creator-summit', name: '叶青禾', phone: '13900139005', idType: 'idcard', idNumber: '440106199608250082', entryMode: 'single', entryDate: inFiveDays, status: 'pending', addedAt: new Date(referenceNow.getTime() - 30 * 60 * 1000).toISOString() },
    { id: 'tkt-06', ticketNumber: 'Z202606', eventId: 'evt-indie-carnival', name: '季清朗', phone: '13900139006', idType: 'idcard', idNumber: '440106199705180094', entryMode: 'multiple', entryDate: inTenDays, entryDateEnd: inTwelveDays, status: 'entered', addedAt: new Date(referenceNow.getTime() - 20 * 60 * 1000).toISOString() },
  ];

  // Deterministic realistic 7-day + recent 12-hour traffic curve across 4 channels
  const verifyRecords: VerifyRecord[] = [];
  const names = ['林知夏', '陆景行', '沈砚辞', '唐书瑶', '顾清欢', '苏晚晴', '程既明', '江映雪', '周明轩', '许嘉宁', '梁予安', '何景深'];
  const channelPool = ['展商证件', '展商证件', '展商证件', '展商证件', 'VIP 赠票', 'VIP 赠票', '特邀嘉宾', '合作媒体'];
  const dailyVolumes = [72, 86, 94, 108, 124, 140]; // Past 6 days
  let seq = 1;

  dailyVolumes.forEach((count, dayIndex) => {
    const daysAgo = 6 - dayIndex;
    for (let i = 0; i < count; i++) {
      const ts = new Date(referenceNow);
      ts.setDate(ts.getDate() - daysAgo);
      ts.setHours(9 + (i % 9), (i * 11) % 60, 0, 0);
      const isFailed = i > 0 && i % 19 === 0;
      const person = names[(seq + i) % names.length];
      verifyRecords.push({
        id: `vr-hist-${seq++}`,
        eventId: i % 5 === 0 ? 'evt-creator-summit' : i % 7 === 0 ? 'evt-indie-carnival' : 'evt-ffacg-2026',
        ticketNumber: `Z${String(202600 + seq)}`,
        name: person,
        identityInfo: `138001380${String(seq % 99).padStart(2, '0')}`,
        type: channelPool[(seq + i) % channelPool.length],
        mode: i % 3 === 0 ? '快速扫描' : '扫码核销',
        operator: '超级管理员',
        status: isFailed ? 'failed' : 'success',
        time: ts.toISOString(),
      });
    }
  });

  // Recent 12 hours wave for live monitoring chart
  const hourlyWave = [6, 8, 11, 14, 12, 16, 15, 13, 18, 22, 20, 17];
  hourlyWave.forEach((count, index) => {
    const hoursAgo = hourlyWave.length - 1 - index;
    for (let i = 0; i < count; i++) {
      const ts = new Date(referenceNow.getTime() - hoursAgo * 3600 * 1000);
      ts.setMinutes(Math.min(58, Math.floor((i * 54) / Math.max(1, count))), (i * 7) % 60, 0);
      const isFailed = i === count - 1 && (index === 4 || index === 9);
      const person = names[(seq + i) % names.length];
      verifyRecords.push({
        id: `vr-live-${seq++}`,
        eventId: i % 5 === 0 ? 'evt-creator-summit' : i % 8 === 0 ? 'evt-indie-carnival' : 'evt-ffacg-2026',
        ticketNumber: `Z${String(202600 + seq)}`,
        name: person,
        identityInfo: `139001390${String(seq % 99).padStart(2, '0')}`,
        type: channelPool[(seq + i) % channelPool.length],
        mode: i % 3 === 0 ? '快速扫描' : '扫码核销',
        operator: '超级管理员',
        status: isFailed ? 'failed' : 'success',
        time: ts.toISOString(),
      });
    }
  });

  return { events, signees, tickets, verifyRecords };
}
