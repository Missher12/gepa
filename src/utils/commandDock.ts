export interface CommandDockAction {
  id: string;
  label: string;
  path: string;
  keywords: string[];
}

export const DEFAULT_COMMAND_ACTIONS: CommandDockAction[] = [
  { id: 'events', label: '活动管理', path: '/events', keywords: ['活动', '新建', 'event'] },
  { id: 'registrations', label: '登记管理', path: '/registrations', keywords: ['登记', '展商', '摊位', '发证', 'registration', 'exhibitor'] },
  { id: 'sign-in', label: '签到管理', path: '/sign-in', keywords: ['签到', '证件', '参展', 'sign'] },
  { id: 'tickets', label: 'VIP 赠票', path: '/tickets', keywords: ['赠票', '门票', '票务', 'vip', 'ticket'] },
  { id: 'scan', label: '扫码核销', path: '/scan', keywords: ['扫码', '核销', '入场', 'scan'] },
  { id: 'settings', label: '系统设置', path: '/settings', keywords: ['设置', '权限', '配置', 'setting'] },
];

/**
 * Resolves a free-text command input into a direct navigation path when the
 * user presses Enter in the Nixtio Command Dock.
 */
export function resolveCommandAction(
  query: string,
  actions: CommandDockAction[] = DEFAULT_COMMAND_ACTIONS,
): CommandDockAction | null {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return null;

  for (const action of actions) {
    if (action.label.toLowerCase().includes(normalized)) {
      return action;
    }
    if (action.keywords.some((kw) => normalized.includes(kw.toLowerCase()) || kw.toLowerCase().includes(normalized))) {
      return action;
    }
  }
  return null;
}

export function getPageSectionTitle(pathname: string): string {
  if (pathname === '/' || pathname === '') return 'FFACG 总览';
  if (pathname.startsWith('/events')) return '活动管理';
  if (pathname.startsWith('/registrations')) return '登记管理';
  if (pathname.startsWith('/sign-in')) return '签到管理';
  if (pathname.startsWith('/tickets')) return '赠票管理';
  if (pathname.startsWith('/scan')) return '扫码核销';
  if (pathname.startsWith('/settings')) return '系统设置';
  if (pathname.startsWith('/audit-log')) return '操作日志';
  if (pathname.startsWith('/api-monitor')) return '接口监控';
  return 'FFACG 工作台';
}
