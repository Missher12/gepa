<div align="center">

<h1>Fitool Verify · 活动身份与凭证核验</h1>

<p>集中管理活动身份信息、参展凭证、票务与现场核验流程。</p>

<p>
  <a href="https://github.com/Missher12/Verify/releases/tag/V15.4"><img src="https://img.shields.io/badge/Release-V15.4-4D6BFE?style=flat-square" alt="Release: V15.4"></a>
  <a href="https://github.com/Missher12/Verify"><img src="https://img.shields.io/badge/%E6%96%87%E6%A1%A3-%E4%B8%AD%E6%96%87-4D6BFE?style=flat-square" alt="文档: 中文"></a>
</p>

<p><a href="#功能一览">功能一览</a> · <a href="#快速开始">快速开始</a> · <a href="#详细文档">详细文档</a></p>

</div>

---

## 功能一览

| 能做什么 | 说明 |
| --- | --- |
| **活动与身份** | 围绕活动组织身份资料录入与权限管理。 |
| **凭证与核验** | 管理对应的参展、票务及身份核验工作流。 |
| **外部对接** | 按活动配置腾讯身份核验与同高门禁推送。 |
| **部署结构** | 前端、内部 API 与已有 MySQL 数据库分层运行。 |

## 快速开始

1. 按下方开发说明准备 Node.js 与自己的 MySQL，复制并配置环境模板。
2. 分别启动 API 与前端；生产部署按 Docker 和反向代理说明操作。
3. 由管理员配置各活动所需的身份核验与门禁功能，再核对实际业务结果。

> 这是私有仓库，需要使用有访问权限的 GitHub 账号查看和下载。

## 使用前了解

- 身份核验与正式门禁推送需要管理员明确配置和启用；源码发布不代表已替某个环境完成部署。

## 详细文档

[项目原说明](../README.md) · [版本历史](../VERSION_HISTORY.md)

原有功能细节、配置、截图与验证记录保留在上述文档中，历史结论按其注明的版本理解。
