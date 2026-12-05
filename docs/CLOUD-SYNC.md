# 云同步服务（Cloudflare）开发与运行规范

> 状态：本地 ZIP 分块上传原型已完成并通过本地冒烟测试；APAC 试点 D1 已应用 `0001_upload_protocol.sql`，只有空表结构；Worker 已部署但无公开目标，数据接口关闭；R2 桶、手机号登录和 App 同步均未启用。
> 更新：2026-12-05

## 1. 当前架构与文件边界

云同步是用户主动开启的额外副本，不替代本地数据库。同步关闭、网络中断或云服务停用时，日记等本地功能必须照常工作。

| 路径 | 职责 |
| --- | --- |
| `worker/cloud-sync/src/index.js` | Worker 入口、路由、认证模式开关 |
| `worker/cloud-sync/src/uploads.js` | ZIP 分块校验、R2 multipart 上传、状态机和过期清理 |
| `worker/cloud-sync/src/quota.js` | 项目级存储预留及 R2 A/B 类操作计数 |
| `worker/cloud-sync/migrations/` | D1 正向迁移 |
| `worker/cloud-sync/test/local-upload-smoke.mjs` | 虚构 ZIP 的本地上传冒烟流程 |
| `worker/cloud-sync/wrangler.jsonc` | 远端 Worker 配置；绑定 APAC D1，公开路由、日志、Cron 与 R2 暂时关闭 |
| `worker/cloud-sync/wrangler.local.jsonc` | 本地专用 D1/R2 模拟器配置 |
| `docs/CLOUD-SYNC-DESIGN.md` | 产品边界、账户/设备/分支及七个恢复槽设计 |

现有 PWA 与 Web Push Worker 不在本目录，也不得在本目录配置中覆盖它们。

当前远端 D1 使用 `--location=apac` 创建，确认位置为 APAC，尚无用户记录。Worker 版本已上传至 Cloudflare，但没有部署目标 (`workers_dev=false`、无 route)，无外部请求可到达；R2 binding、日志和 Cron 均未启用。Cloudflare 将 `--location` 定义为位置提示而非固定机房或数据驻留保证；任何真实用户数据试点前，都要重新评估数据位置、服务可达性与用户告知。

```text
当前已实现：本地调用方 → CloudSync Worker → 本地 D1 + 本地 R2 模拟器
后续目标：App 本机数据库 → 持久化 outbox / ZIP → CloudSyncProvider → Cloudflare Worker → D1 + 私有 R2
```

当前原型只完成完整 ZIP 的分块传输，不是记录级实时同步。App 适配器、outbox、手机号会话、设备/主源管理、恢复槽列表、下载恢复流程都还未实现。

## 2. 不可破坏的数据安全规则

1. **本地先保存**：任何同步请求都发生在本机数据事务成功之后；网络错误不能回滚本机数据。
2. **默认关闭**：生产配置中的 `CLOUD_SYNC_MODE` 保持 `disabled`。没有登录会话、没有用户主动启用时，不能上传用户数据。
3. **账户由认证确定**：生产接口从已验证会话解析内部 `accountId` / `deviceId`；绝不信任客户端 body 中的账户归属字段。
4. **恢复点不原位覆盖**：新上传先作为独立会话和临时对象；分块、清单、对象长度验证全部通过后才登记完成。失败只能留下待清理临时对象，不能损伤旧恢复点。
5. **失败关闭**：D1 无法写操作计数、额度到达应用上限、会话状态不一致时，不继续调用 R2 写入。
6. **传输完整性**：每块按 SHA-256 校验；完整清单绑定总长度、分块尺寸和有序摘要。ZIP CRC32 在将来下载恢复时再由归档读取器验证；R2 ETag 不代表整文件 SHA-256。
7. **不记录日记内容**：Worker 日志只记录事件名、HTTP 路径、错误类型等排错字段；禁止写入手机号、验证码、Authorization、ZIP 内容、记录标题或 AI 密钥。
8. **不发布公开桶**：R2 必须私有；不绑定公开开发域名，不把对象 URL 当账户权限控制。

### 当前应用额度闸门

- R2 总对象与预留空间上限：5 GiB。
- Worker 每个 UTC 月最多允许 500,000 次 A 类和 5,000,000 次 B 类操作。
- 当前 Cloudflare 账号的 R2 只供星芒记录者使用，这是用户已定的隔离约定。
- 这些是应用侧拒绝规则，不是 Cloudflare 的账单上限；平台免费额度和账期按账号计算。任何远端启用前都要重新核对官方价格、账期和控制台的硬停能力。没有可验证的硬停时，不得把“不会产生账单”作为承诺。

## 3. 本地开发和可重复冒烟

本地测试只能使用虚构数据。专用持久化目录采用 `.local/cloud-sync-smoke/`，不要复用未知的 `.wrangler/` 状态，也不要把真实日记副本复制进测试目录。

1. 将 `worker/cloud-sync/.dev.vars.example` 复制为 `worker/cloud-sync/.dev.vars`，替换成长随机的本地令牌；该文件必须保持 Git 忽略状态。
2. 在仓库根目录运行本地迁移：

   ```powershell
   npm exec -- wrangler d1 migrations apply starburst-cloud-sync-local --local --config worker/cloud-sync/wrangler.local.jsonc --persist-to .local/cloud-sync-smoke/state
   ```

3. 只监听回环地址启动 Worker：

   ```powershell
   npm exec -- wrangler dev --config worker/cloud-sync/wrangler.local.jsonc --persist-to .local/cloud-sync-smoke/state --ip 127.0.0.1 --port 8792
   ```

4. 在另一 PowerShell 窗口，将同一测试令牌放入进程变量，再运行冒烟脚本：

   ```powershell
   $env:CLOUD_SYNC_TEST_TOKEN = '<本地测试令牌>'
   node worker/cloud-sync/test/local-upload-smoke.mjs
   ```

脚本会在内存生成小 ZIP，验证损坏分块拒绝、相同分块重试幂等、上传完成、取消上传及额度释放。不读应用数据库，不访问远端 Cloudflare。结束后停止本地 Worker；仅当专用 `.local/cloud-sync-smoke/` 确认只包含该次合成数据时，才清理这个精确目录。

## 4. 认证、账号与设备

本地 bearer token 仅用于回环地址上的假数据测试。它不是账户认证，禁止复制到 Cloudflare 环境变量、生产 Secret 或 App。

生产接入前必须实现并单独审查：

- 手机验证码请求限频、验证码有效期、一次性使用和防枚举；短信供应商的费用、签名和模板单独确认。
- 服务端校验短信并签发短期会话；服务端保存手机号到账户 ID 的映射，不保存账户密码。
- 每次请求校验会话、账户、设备和权限；Token 只能放在 Cloudflare Secret 或安全的本机凭据存储里，不能写进 `VITE_*`、源码或日志。
- 账户设备列表、当前主源和 `sourceEpoch`；切主源必须使旧主源代次失效。
- 变更级同步使用持久化 outbox、`changeId` 幂等键、`baseRevision` 冲突检测和明确的本机分支处理。ZIP 只作为完整恢复点，不能拿每次全库 ZIP 冒充增量同步。

在上述能力没有完成前，远端数据路由保持关闭，不得让真实用户登录或上传真实记录。

## 5. Cloudflare 资源创建、迁移与部署闸门

创建资源或运行任何 `--remote` 命令前，先执行 `wrangler whoami` 确认账号，并在控制台核实账号、区域/位置、R2 计费状态、实际免费额度与消费限制。创建 D1 时，对中国用户的试点可指定 `--location=apac`，但这不是驻留保证。记录资源归属及结果，不记录 Token。

远端资源只允许使用项目独立名称，至少分开试点与正式环境；D1 数据库和 R2 桶不能与 Web Push、AI 代理或其他项目共用。R2 保持私有，Worker 默认模式保持 `disabled`。

### 计费前检查

R2 可能要求启用按量计费或添加支付方式。应用中的 5 GiB / A/B 上限不能阻止 Cloudflare 对其他资源或超出免费额度部分出账。继续前必须确认：

- 免费额度如何按当前账号结算、按哪个账期重置；
- 控制台是否存在可强制停服的消费上限，而不仅是邮件告警；
- Workers、D1、R2 各自超限时的真实行为；
- 短信、域名、日志等非 R2 成本是否为零或另有预算。

如果只有告警而无平台硬停，先停止在创建/绑定可计费服务这一步，向账户所有者说明可能费用，再由账户所有者决定是否继续。不得自行切换付费 Workers 计划。

**2026-12-05 官方核查结果**：R2 开通流程要求完成订阅结算；购买 Cloudflare 产品需要账户已有主支付方式。Cloudflare 当前的 Spend Management 仅支持 Workers 与 Durable Objects，Workers 上限不包括 R2；账号级 budget alert 只通知、不停服。Cloudflare 还明确说明限额不是最终账单的绝对上限。若账户所有者要求绝不产生超额账单，当前 Cloudflare R2 不满足这一硬性保证，不能仅凭应用限额开通。详见 [R2 开通](https://developers.cloudflare.com/r2/get-started/)、[主支付方式要求](https://developers.cloudflare.com/billing/get-started/create-billing-profile/) 和 [Spend Management 的覆盖范围与限制](https://developers.cloudflare.com/billing/manage/spend-management/)。

### D1 与 Worker 变更

1. 每份 D1 迁移先在独立本地状态应用，并用假数据验证。
2. 迁移采用可前滚兼容的增量改动；删除列、清空表、重建数据或不可逆迁移必须另行评审与授权。
3. 远端迁移前核实数据库名/ID和当前迁移状态，按 Cloudflare 支持的方式做恢复点；不得因为 Wrangler 交互提示而盲目确认。
4. Worker 部署先核对 diff、资源绑定和 Secret 名称，再执行 dry-run；生产部署需独立确认并在部署后检查 `/health`、日志、绑定及默认关闭状态。
5. Worker 回滚不等于 D1 回滚。schema 迁移必须与新旧 Worker 兼容，不能依赖部署撤回恢复已删数据。

远端配置中的 D1 ID 指向已建的 APAC 试点库；本地配置中的 ID 是本地占位符。远端 Worker 配置没有 R2 绑定，也关闭 `workers_dev`、日志和 Cron；当前不会接收用户请求或运行定时任务。不要为了让部署成功而开通付费计划或启用数据路由。

## 6. 提交与阶段验收

- 修改前查看 `git status` 与 `git log -1`；只提交本阶段自己的文件，遵循仓库的 pathspec 提交规则。
- 一个阶段完成并通过检查后单独提交；不得顺手带入其他协作者的改动。
- Worker 协议改动至少运行本地冒烟脚本；全仓库代码改动遵循 `AGENTS.md` 的测试、类型检查和 lint 要求。
- 部署、远端 D1 迁移、真实短信发送或任何真实用户数据上传都不是普通本地测试；必须先完成对应风险核对与用户授权。

## 7. 关联资料

- 产品规则、同步冲突与账户槽位：[`CLOUD-SYNC-DESIGN.md`](CLOUD-SYNC-DESIGN.md)
- 本地 Worker 接口和命令：[`worker/cloud-sync/README.md`](../worker/cloud-sync/README.md)
- PWA 与 Web Push 约定：[`PWA-IOS.md`](PWA-IOS.md)
- [R2 定价与免费额度](https://developers.cloudflare.com/r2/pricing/)
- [Workers 资源限制](https://developers.cloudflare.com/workers/platform/limits/)
- [D1 定价与限制](https://developers.cloudflare.com/d1/platform/pricing/)
- [R2 Multipart API](https://developers.cloudflare.com/r2/api/workers/workers-multipart-usage/)
- [Cloudflare 计费 FAQ](https://developers.cloudflare.com/billing/understand/faq/)
