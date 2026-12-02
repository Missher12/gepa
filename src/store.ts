export type IDType = 'idcard' | 'passport' | 'hk_macau_taiwan';

export function generateHashId(prefix: string): string {
  // crypto.randomUUID() requires HTTPS; fallback to getRandomValues for HTTP
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    const uuid = crypto.randomUUID().replace(/-/g, '');
    return `${prefix}-${uuid.slice(0, 16)}`;
  }
  const arr = new Uint32Array(4);
  crypto.getRandomValues(arr);
  const hex = Array.from(arr, (n) => n.toString(16).padStart(8, '0')).join('');
  return `${prefix}-${hex.slice(0, 16)}`;
}

export const ID_LABELS: Record<IDType, string> = {
  idcard: '身份证',
  passport: '护照',
  hk_macau_taiwan: '港澳台通行证',
};

export const ID_REGEX: Record<IDType, RegExp> = {
  idcard: /(^\d{17}[\dXx]$)|(^\d{15}$)/,
  passport: /(^[EeGgDdSsPp]\d{8}$)|(^[a-zA-Z]\d{7,9}$)|(^[a-zA-Z0-9]{5,17}$)/,
  hk_macau_taiwan: /(^[Cc]\d{8}$)|(^[LlTt]\d{8}$)|(^[HMhm]\d{10}$)|(^\d{8}$)|(^[a-zA-Z0-9]{5,21}$)/,
};

export const COUNTRY_CODES = [
  { code: '+86', label: '中国大陆 +86', regex: /^1[3-9]\d{9}$/, length: 11 },
  { code: '+852', label: '中国香港 +852', regex: /^[5-9]\d{7}$/, length: 8 },
  { code: '+853', label: '中国澳门 +853', regex: /^[6]\d{7}$/, length: 8 },
  { code: '+886', label: '中国台湾 +886', regex: /^[0]\d{8,9}$/, length: 10 },
  { code: '+81', label: '日本 +81', regex: /^[7-9]0\d{8}$/, length: 11 },
  { code: '+82', label: '韩国 +82', regex: /^1[0-9]\d{8,9}$/, length: 11 },
  { code: '+65', label: '新加坡 +65', regex: /^[89]\d{7}$/, length: 8 },
  { code: '+60', label: '马来西亚 +60', regex: /^1[0-9]\d{7,8}$/, length: 10 },
  { code: '+66', label: '泰国 +66', regex: /^[89]\d{8}$/, length: 10 },
  { code: '+1', label: '美国/加拿大 +1', regex: /^\d{10}$/, length: 10 },
  { code: '+44', label: '英国 +44', regex: /^7\d{9}$/, length: 10 },
  { code: '+other', label: '其他地区', regex: /^\d{5,15}$/, length: 0 },
];

export type IdentityVerificationMetadata = {
  status: 'verified';
  provider: 'tencent_faceid';
  verifiedAt: string;
};

export type ExhibitorLinkMode = 'independent' | 'unified';

export type Exhibitor = {
  id: string;
  createdByUserId?: string;
  createdByName?: string;
  createdAt?: string;
  customUid?: string;
  type?: string;
  badgeCategory?: string;
  linkMode?: ExhibitorLinkMode | 'inherit';
  name: string;
  boothNumber?: string;
  contactName?: string;
  phone?: string;
  phoneCode?: string;
  idType?: IDType;
  idNumber?: string;
  password?: string;
  businessPassword?: string;
  passwordVersion?: number;
  passwordExpiry?: string;
  linkExpiry?: string;
  disabled?: boolean;
  revokedBadgeNumbers?: string[];
  hasSubmitted: boolean;
  maxAttendees?: number;
  identityVerification?: IdentityVerificationMetadata;
};

export type Event = {
  id: string;
  title: string;
  date: string;
  dateEnd?: string;
  timeZone?: string;
  time?: string;
  location?: string;
  businessPassword?: string;
  defaultLinkMode?: ExhibitorLinkMode;
  registrationOpenAt?: string;
  registrationDeadline?: string;
  avatarOpenAt?: string;
  badgeOpenAt?: string;
  identityVerificationEnabled?: boolean;
  exhibitors: Exhibitor[];
};

export type Signee = {
  id: string;
  eventId: string;
  exhibitorId?: string;
  badgeNumber?: string;
  isPrimaryContact?: boolean;
  name: string;
  phone: string;
  phoneCode?: string;
  idType?: IDType;
  idNumber?: string;
  photo?: string;
  avatarUploadedAt?: string;
  badgeClaimedAt?: string;
  badgeClaimedBy?: string;
  extraFields?: Record<string, string>;
  role: string;
  status: 'pending' | 'signed_in';
  identityVerification?: IdentityVerificationMetadata;
};

export type TicketRecord = {
  id: string;
  ticketNumber?: string;
  accessVersion?: number;
  eventId: string;
  name: string;
  phone: string;
  phoneCode?: string;
  idNumber: string;
  idType?: IDType;
  photo?: string;
  entryMode: 'single' | 'multiple';
  entryDate: string;
  entryDateEnd?: string;
  status?: 'pending' | 'entered';
  addedAt: string;
  verifyCode?: string;
  identityVerification?: IdentityVerificationMetadata;
};

export type VerifyRecord = {
  id: string;
  ticketId?: string;
  signeeId?: string;
  ticketNumber?: string;
  name: string;
  identityInfo: string;
  type: string;
  mode: string;
  operator?: string;
  eventId?: string;
  status: 'success' | 'failed';
  time: string;
};

export const systemSettings = {
  systemName: 'FFACG',
  systemLogo: '',
  systemTitle: 'FFACG',
  systemFavicon: '',
  adminName: '超级管理员',
  adminEmail: 'admin@local',
  adminAvatar: 'https://i.pravatar.cc/150?img=11',
  adminPassword: '',
  theme: 'light',
  primaryColor: 'indigo',
  enableCustomUid: true,
  defaultMasking: false,
  allowDuplicateCheckIn: false,
  reentryCooldown: 5,
  ticketWatermark: true,
  autoRefreshQrCode: true,
  qrCodeRefreshInterval: 10,
  guestTicketSessionMinutes: 60,
  allowSelfRegistration: false,
  scanBackground: '',
  portalBackground: '',
  portalTitle: '展商人员登记系统',
  portalSubtitle: '请填写准确的参会人员信息，以便制证入场',
  portalLogo: '',
  portalCopyright: '© 2026 FFACG 版权所有',
  loginTitle: '系统入场凭证',
  loginSubtitle: '系统授权验证',
  loginSystemName: 'FFACG',
  loginOrgName: '主办方管理处',
  loginBackground: 'https://images.unsplash.com/photo-1557683311-eac922347aa1?q=80&w=2629&auto=format&fit=crop',
  portalCardTitle: '展商通道',
  portalCardSubtitle: '登记提报入口',
  portalSystemAccess: '证件登记后台',
  guestPortalTitle: 'VIP 赠票通道',
  guestPortalSubtitle: '专属邀请凭证',
  guestPortalSystemAccess: '贵宾接待服务',
  guestPortalBackground: '',
  loginPath: '/login',
  portalPath: '/portal',
  guestPortalPath: '/guest-portal',
  customDomain: '',
  ticketPrefix: 'Z',
  signInPrefix: 'S',
  rateLimitLogin: 60,
  rateLimitPublic: 120,
  rateLimitWrite: 60,
  rateLimitLookup: 40,
};

export const eventsData: Event[] = [];
export const signeesData: Signee[] = [];
export const ticketsData: TicketRecord[] = [];
export const verifyRecordsData: VerifyRecord[] = [];
