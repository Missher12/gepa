# Fitool Verify

当前版本：`V15.4`。历史版本、编号规则和归档说明见 [`VERSION_HISTORY.md`](VERSION_HISTORY.md)。

前端端口：`60020`
内部 API 端口：`60021`

默认管理员用户名：`admin`

生产环境必须在 `.env` 中设置强 `ADMIN_PASSWORD` 和 `SESSION_SECRET`。

## 本地开发

1. `npm install`
2. 复制 `.env.example` 为 `.env`
3. 修改 `.env` 里的 1Panel 数据库连接
4. 启动 API：`npm run api`
5. 启动前端：`npm run dev`

## Docker 部署

项目不包含 MySQL 容器，会连接 1Panel 已有数据库。

1. 在 1Panel 创建数据库 `fitool_db` 和对应数据库用户
2. 如果数据库不在宿主机 `3306`，修改 `docker-compose.yml` 的 `DB_HOST` 和 `DB_PORT`
3. 在 `.env` 中设置 `DB_PASSWORD`、强 `ADMIN_PASSWORD`、强 `SESSION_SECRET`；默认空 `CORS_ORIGIN` 表示只允许同源反代访问 API
4. 执行：

```bash
docker compose up -d --build
```

打开 `http://服务器IP:60020` 访问后台。

安全配置下，`60021` 只绑定到服务器本机 `127.0.0.1`，不要用公网 `http://服务器IP:60021/api/health` 检查。外部健康检查请用：

```text
http://服务器IP:60020/api/health
```

服务器本机内检查 API：

```bash
curl http://127.0.0.1:60021/api/health
```

### 身份证姓名二要素核验

该功能按活动开启，且只有超级管理员可修改开关。新环境和未配置环境默认关闭，不会调用外部服务。推荐由超级管理员进入“设置 → 身份核验”，填写腾讯云 SecretId、SecretKey 并保存；服务端会加密保存凭据并自动生成独立回执密钥，无需重启容器。

环境变量仍可作为只读后备配置：

```text
IDENTITY_VERIFICATION_RECEIPT_SECRET=<独立的至少 32 字节随机密钥>
TENCENTCLOUD_SECRET_ID=<最小权限子账号 SecretId>
TENCENTCLOUD_SECRET_KEY=<对应 SecretKey>
TENCENTCLOUD_FACEID_REGION=
TENCENTCLOUD_FACEID_ENDPOINT=faceid.tencentcloudapi.com
```

密钥不得使用 `VITE_` 前缀，也不得写入源码、浏览器存储或日志。信息填写页会在后台异步核验，但最终写入仍由服务端的短时、绑定活动与操作人的签名回执强制校验。

### 同高门禁推送

同高门禁位于超级管理员专属的“设置 → 门禁管理”。新环境中每场活动的人员推送和赠票推送都默认关闭，不会产生对外请求。使用时先在设置中心填写 AppId 与 AppSecret；凭证只会提交到服务端并使用字段绑定的 AES-256-GCM 加密保存，接口仅返回是否已配置，旧值不会回显。

每场 Verify 活动需要手工填写同高 ProjectId，再确认开启活动人员推送。开启后，已完成身份信息录入且符合规则的活动人员会在后台自动补推；大陆身份证必须已经通过服务器签发的腾讯二要素核验，护照及港澳台证件通过本地格式校验即可进入推送流程。赠票推送保持独立且默认关闭。

推送任务和结果记录在独立 MySQL 表中。设置中心提供状态统计、遮罩日志、失败任务重试和手动补推；编辑人员会推送新版本，删除人员、停用赠票推送或迁移 ProjectId 会生成撤销任务。业务保存事务只写入队列，不在数据库锁内访问同高；实际 HTTPS 调用由后台工作器执行。

如需部署到其他域名，设置 `PUBLIC_ORIGIN` 为外部可访问的 HTTPS 源（只允许协议、域名和可选端口，不含路径、账号或密码），用于生成短时、单图片绑定的门禁照片地址。任何同高凭证值都不得出现在源码、文档、命令历史、日志或备份清单中。

## 运维脚本

### 手动备份

```bash
cd /opt/Verify
scripts/backup.sh
```

备份默认写入 `/opt/Verify-backups/verify-YYYYMMDD-HHMMSS`，包含源码、Compose 渲染配置、容器元数据、最近容器日志和数据库 dump。默认保留 14 天，可用 `BACKUP_RETENTION_DAYS=30 scripts/backup.sh` 调整。

### 安全部署

```bash
cd /opt/Verify
scripts/deploy.sh
```

部署脚本会先备份，再在 Node 容器里执行 `npm test`、`npm run lint`、`npm run build:all`，通过后才执行 `docker compose up -d --build` 并检查 `60020`、`60021` 健康接口。

### 管理员凭据

如果系统曾自动替换默认管理员密码，新密码保存在 `/root/verify-admin-credentials-*.txt`，文件权限应保持 `600`。
