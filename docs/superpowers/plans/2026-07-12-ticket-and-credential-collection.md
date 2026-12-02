# 赠票与证件收集安全闭环实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让赠票核销和展商证件收集由服务端原子命令处理，并补齐身份、隐私、照片和批量管理闭环。

**Architecture:** 新增小型业务策略模块承载身份、时区和核销规则；`server/index.ts` 只负责路由与事务编排。前端扫描和后台操作调用命令接口，不再修改全量应用状态。公开门户不保存可恢复的 PII。

**Tech Stack:** React 19、TypeScript、Express、MySQL、Node test、现有 Cookie 会话与 SSE。

## Global Constraints

- 所有行为变更先用 Node test 写失败用例并观察失败。
- 证件照仅接受既有安全 raster data URL 策略。
- 公开响应不返回未验证人员的 PII。
- 未设活动时区时固定使用 `Asia/Shanghai`。
- 不引入新运行时依赖。

---

### Task 1: 共享身份与业务日策略

**Files:**
- Create: `server/identityPolicy.ts`
- Create: `server/identityPolicy.test.ts`
- Create: `server/eventDatePolicy.ts`
- Create: `server/eventDatePolicy.test.ts`
- Modify: `server/exhibitorSubmission.ts`
- Modify: `server/index.ts`

**Interfaces:**
- Produces `normalizeIdentity(idType, idNumber): { idType, idNumber, key } | null`。
- Produces `isValidIdentity(idType, idNumber): boolean`。
- Produces `eventBusinessDate(event, now): string`。

- [ ] **Step 1: 写失败测试**

```ts
assert.equal(isValidIdentity('idcard', 'abc'), false);
assert.equal(normalizeIdentity('passport', ' p-001 ')?.key, 'passport:P-001');
assert.equal(eventBusinessDate({ timeZone: 'Asia/Shanghai' }, new Date('2026-07-11T16:30:00.000Z')), '2026-07-12');
```

- [ ] **Step 2: 运行失败测试**

Run: `node --import tsx --test server/identityPolicy.test.ts server/eventDatePolicy.test.ts`

- [ ] **Step 3: 实现最小策略**

```ts
export function eventBusinessDate(event: any, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: event?.timeZone || 'Asia/Shanghai' }).format(now);
}
```

实现三种现有证件类型的正则校验和大写规范化，并让展商人员、联系人和赠票创建复用它。

- [ ] **Step 4: 验证**

Run: `node --import tsx --test server/identityPolicy.test.ts server/eventDatePolicy.test.ts server/exhibitorSubmission.test.ts`

### Task 2: 锁定公开展商入口与活动内身份唯一性

**Files:**
- Modify: `server/exhibitorSubmission.ts`
- Modify: `server/exhibitorSubmission.test.ts`
- Modify: `server/index.ts`
- Modify: `scripts/scriptSafety.test.ts`

**Interfaces:**
- `mergeExhibitorAttendees` 拒绝同活动、不同展商的同一 identity key，返回 `409`。
- `/api/public/validate-password` 只在具体展商联系人校验完成后返回人员列表。

- [ ] **Step 1: 写失败测试**

```ts
assert.throws(() => mergeExhibitorAttendees({ state: { signees: [{ eventId: 'e1', exhibitorId: 'A', idType: 'passport', idNumber: 'P-001' }] }, event: { id: 'e1' }, exhibitor: { id: 'B', maxAttendees: 5 }, attendees: [{ name: 'B', phone: '13800138000', idType: 'passport', idNumber: 'P-001' }], createId: () => 'new' }), /已登记/);
```

- [ ] **Step 2: 运行失败测试**

Run: `node --import tsx --test server/exhibitorSubmission.test.ts scripts/scriptSafety.test.ts`

- [ ] **Step 3: 实现最小改造**

使用活动全部人员的 identity key 初始化去重集合。全局密码会话不返回 `signees`，也不允许公开请求创建未绑定展商；具体展商会话继续保留现有身份校验、容量和密码版本校验。

- [ ] **Step 4: 验证**

Run: `node --import tsx --test server/exhibitorSubmission.test.ts scripts/scriptSafety.test.ts`

### Task 3: 服务端赠票核销命令

**Files:**
- Create: `server/ticketCheckInPolicy.ts`
- Create: `server/ticketCheckInPolicy.test.ts`
- Modify: `server/index.ts`
- Modify: `server/ticketQrPolicy.test.ts`

**Interfaces:**
- `POST /api/check-ins/tickets` body: `{ ticketId, vc, qrToken, reason?: string }`。
- Response: `{ record, ticket, outcome: 'success' | 'duplicate' | 'cooldown' | 'expired' | 'not_yet' }`。

- [ ] **Step 1: 写失败测试**

```ts
assert.equal(evaluateTicketCheckIn({ entryMode: 'single', status: 'pending', entryDate: '2026-07-12' }, '2026-07-12').outcome, 'success');
assert.equal(evaluateTicketCheckIn({ entryMode: 'single', status: 'entered', entryDate: '2026-07-12' }, '2026-07-12').outcome, 'duplicate');
```

- [ ] **Step 2: 运行失败测试**

Run: `node --import tsx --test server/ticketCheckInPolicy.test.ts server/ticketQrPolicy.test.ts`

- [ ] **Step 3: 实现最小命令**

路由必须要求 scanner/ticket_admin 以上角色、校验短时 QR、在 `withTransaction` 内更新票与新增核销记录；事务完成后才广播 SSE。裸票号、手机号、证件号和非 `vip_ticket` 扫描输入不获得核销路径。

- [ ] **Step 4: 验证**

Run: `node --import tsx --test server/ticketCheckInPolicy.test.ts server/ticketQrPolicy.test.ts scripts/scriptSafety.test.ts`

### Task 4: 扫描与后台人工核销改接命令

**Files:**
- Modify: `src/pages/Scan.tsx`
- Modify: `src/pages/Tickets.tsx`
- Modify: `src/publicApi.ts`
- Modify: `scripts/scriptSafety.test.ts`

**Interfaces:**
- `checkInTicket(payload)` 调用 `/check-ins/tickets`。
- 扫描页仅解析结构化 `vip_ticket`，其余输入显示无效凭证。

- [ ] **Step 1: 写失败源码契约测试**

```ts
assert.doesNotMatch(scan, /t\.phone && text\.includes/);
assert.match(scan, /checkInTicket\(/);
assert.match(tickets, /manualCheckInTicket\(/);
```

- [ ] **Step 2: 运行失败测试**

Run: `node --import tsx --test scripts/scriptSafety.test.ts`

- [ ] **Step 3: 实现最小前端改造**

移除本地票据匹配、状态突变和 `saveNow()` 核销保存；用命令响应更新展示。后台人工核销与撤销必须填原因，并展示服务端记录。

- [ ] **Step 4: 验证**

Run: `node --import tsx --test scripts/scriptSafety.test.ts && npm run lint`

### Task 5: 访客隐私与区号匹配

**Files:**
- Modify: `src/pages/GuestPortal.tsx`
- Modify: `src/publicApi.ts`
- Modify: `server/index.ts`
- Modify: `scripts/scriptSafety.test.ts`

**Interfaces:**
- `lookupTicket` 传递并服务端匹配 `phoneCode`。
- 成功凭证不写入 `sessionStorage`。

- [ ] **Step 1: 写失败测试**

```ts
assert.doesNotMatch(guestPortal, /sessionStorage\.setItem\(CACHE_KEY/);
assert.match(server, /t\.phoneCode === String\(phoneCode \|\| ''\)\.trim\(\)/);
```

- [ ] **Step 2: 运行失败测试**

Run: `node --import tsx --test scripts/scriptSafety.test.ts`

- [ ] **Step 3: 实现最小改造**

删除 PII 成功页缓存及恢复逻辑，退出只清理当前内存状态；查询路由将区号与号码同时匹配，并保留历史空区号的兼容规则。

- [ ] **Step 4: 验证**

Run: `node --import tsx --test scripts/scriptSafety.test.ts`

### Task 6: 展商人员照片、编辑和导出

**Files:**
- Modify: `src/pages/ExhibitorPortal.tsx`
- Modify: `server/exhibitorSubmission.ts`
- Modify: `server/exhibitorSubmission.test.ts`
- Modify: `src/pages/Events.tsx`
- Modify: `src/pages/SignInManagement.tsx`
- Modify: `src/utils/csv.ts`
- Modify: `src/utils/csv.test.ts`

**Interfaces:**
- 展商人员 `photo?: string` 经过 `isAllowedTicketPhotoReference` 后保留。
- 后台编辑保留 `exhibitorId` 与 `badgeNumber`。

- [ ] **Step 1: 写失败测试**

```ts
assert.equal(mergeExhibitorAttendees({ attendees: [{ name: 'A', phone: '13800138000', idType: 'idcard', idNumber: '110105199001011234', photo: safePng }], /* fixture */ }).addedSignees[0].photo, safePng);
assert.match(csv, /badgeNumber/);
```

- [ ] **Step 2: 运行失败测试**

Run: `node --import tsx --test server/exhibitorSubmission.test.ts src/utils/csv.test.ts`

- [ ] **Step 3: 实现最小改造**

人员卡片添加受限照片选择与预览；服务端保留安全照片。后台编辑复用既有表单字段但不丢失展商归属；CSV 导出加入证件编号、证件编号和展商字段，永不导出照片数据。

- [ ] **Step 4: 验证**

Run: `node --import tsx --test server/exhibitorSubmission.test.ts src/utils/csv.test.ts && npm run lint`

### Task 7: 赠票批量导入与导出

**Files:**
- Create: `server/ticketImportPolicy.ts`
- Create: `server/ticketImportPolicy.test.ts`
- Modify: `src/pages/Tickets.tsx`
- Modify: `src/utils/csv.ts`
- Modify: `src/utils/csv.test.ts`
- Modify: `scripts/scriptSafety.test.ts`

**Interfaces:**
- `parseTicketImport(rows, event)` 返回 `{ valid, errors }`，错误含 `row` 与 `message`。
- 相同活动 identity key 的重复行返回现有票，不新增重复数据。

- [ ] **Step 1: 写失败测试**

```ts
assert.deepEqual(parseTicketImport([{ name: 'A', phone: '13800138000', phoneCode: '+86', idType: 'idcard', idNumber: 'bad' }], event).errors[0], { row: 2, message: '证件编号格式不正确' });
```

- [ ] **Step 2: 运行失败测试**

Run: `node --import tsx --test server/ticketImportPolicy.test.ts src/utils/csv.test.ts`

- [ ] **Step 3: 实现最小导入导出**

启用已有导入按钮，展示逐行错误而不是静默禁用；成功行走现有安全保存路径。新增按当前活动筛选的赠票与核销 CSV 导出，字段包含票号、持有人、区号、证件、状态、入场日期和最后核销时间。

- [ ] **Step 4: 验证**

Run: `node --import tsx --test server/ticketImportPolicy.test.ts src/utils/csv.test.ts scripts/scriptSafety.test.ts`

### Task 8: 全量验证与生产发布

**Files:**
- Modify: `docs/superpowers/specs/2026-07-12-ticket-and-credential-collection-design.md` only if implementation reveals a compatibility decision.

- [ ] **Step 1: 运行全量验证**

Run: `npm test && npm run lint && npm run build:all`

Expected: 所有测试通过，前后端构建通过。

- [ ] **Step 2: 发布前人工流程**

验证 scanner 登录后的二维码核销、展商恢复后提交、跨展商重复证件拒绝、访客刷新重新验证、后台 CSV 导入/导出。

- [ ] **Step 3: 发布**

同步源码到 `/opt/Verify`（保留 `.env`、证书、持久化图片），运行 `sh scripts/deploy.sh`，确认备份路径、两端口健康检查和外部 HTTPS 响应头。
