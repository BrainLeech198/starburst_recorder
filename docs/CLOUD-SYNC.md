# 星芒记录者 · 云服务总览与运行规范

更新于 2026-12-12。产品方向、优先级和上线条件以本页为准。下方第 1–8 节保留官方云运行手册。部署状态来自仓库配置和最近一次验收记录，未实时查询控制台。

**当前先让手机和 Windows 电脑之间有一份能恢复的副本。** 本机先保存，用户自愿开启服务。不开启时无需登录，断网、停服或额度耗尽时仍能记录和导出。官方云尚未开放，Windows 双设备恢复尚未验收，现阶段请保留独立 ZIP。

## 三条路线

| 用户想做什么 | 数据存在哪里 | 当前能力与缺口 |
|---|---|---|
| 手机和电脑在家同步 | Windows 内置服务器的独立 SQLite 和 ZIP 对象目录 | 已有 HTTPS 服务、二维码、证书信任和客户端入口。仍用 8 位配对码，待接入邮箱登录并在两台设备上验收 |
| 换机或应用损坏后直接找回文件 | 用户指定目录、另一块硬盘或个人 WebDAV 网盘 | 已有手动 ZIP 导出与旧 JSON 导入。定时写入指定目录和 WebDAV 属于规划，首版只做备份与恢复 |
| 不依赖家中电脑也能同步 | 官方 Worker 处理请求，D1 管账户、设备和版本，私有对象存储保存 ZIP | 邮箱验证码在隔离环境验证通过。生产 D1 已迁移至 0012，Worker 和定时任务已部署但禁用，真实对象存储未接通 |

### 从「我的 → 数据与同步」进入

- **连接服务器**。Windows 和 Android 都可选择官方或自建服务。当前自建连接只支持同一局域网内带端口的私有 IPv4 HTTPS 地址，需兼容星芒协议。扫码可以带入地址和公开证书，用户仍需确认服务器身份。
- **管理服务器**。只有 Windows 提供开服入口。同一台电脑也可连接自己开的服务。开服、设为主源、开启上传是三个独立动作。主机休眠、关机或应用退出会中断服务。
- **独立备份（规划）**。允许在使用一种同步服务的同时，另存完整 ZIP。展示保存位置、最后成功时间、失败原因和重试入口。目录与主库在同一硬盘时仍有共同损坏风险。网盘同步目录写入成功只代表已保存到本机。

### 一次恢复应该是什么样

手机在 10:30 写了一篇带照片的日记，10:35 收到服务器确认。即使手机随后离线，运行中的服务器也应把这次修改纳入北京时间 12:00 的恢复点。若照片仍在待上传队列，页面只能显示上次确认的版本。Windows 主机当时关机则不能声称已按时备份。

七个槽位共用一个账户。五个定时点为今天零点及今天和前三天的中午，另有即时同步和手动指定各一份。多个时间点可以引用同一完整 ZIP 和后续连续增量。**七个恢复点不等于七份独立文件。** ZIP 校验能发现损坏，不能自动修复。计划周期性生成可单独导入的完整 ZIP，验证新文件可读后再按保留规则轮换。独立文件的频率、份数和清理方式待定，不照搬云端回收站规则。

恢复时按服务器版本校验顺序。先列出分支差异，让用户选择保留本机分支内容或采用主源。副设备每次应用前都要导出本机 ZIP 到文件，取消或失败就停止。完整备份可能包含 AI 密钥，首次上传须说明接收方和范围。第三方上传时排除密钥是待设计选项，本地完整导出能力保留。端到端加密延期。

## 开发顺序与验收

| 顺序 | 工作 | 完成依据 |
|---|---|---|
| P0 · 1 | 完善 Windows 开服、同机连接和 Android 连接 | 能找到地址、确认信任、重连，能打开独立数据目录 |
| P0 · 2 | 自建与官方统一邮箱登录 | 部署者配置发件服务，旧配对账户经身份验证后迁移，保留设备与恢复点，手机号显示暂不可用 |
| P0 · 3 | 用含图片的 100 MB 以上虚构数据做双端演练 | 覆盖断网续传、重启、分支、交接、坏包拒绝和空库恢复，逐项核对记录与图片 |
| P1 · 4 | 自动保存到指定目录，再接 WebDAV | 从另一台空设备仅凭一份 ZIP 恢复，模拟空间不足时旧文件仍可用 |
| P1 · 5 | 官方云邀请试点 | 先验证费用边界、真实存储和恢复，再开放少量邮箱账户 |
| P2 · 6–7 | 评估独立进程、Linux、NAS 和 Docker，再评估外网与可选加密 | 单独设计部署、升级、网络访问和密钥恢复 |

## 官方云的阻碍与备选

B2 注册登录和重置邮件曾受阻，可并行排查，不阻塞个人服务器与独立备份。若仍无法使用，优先评估能按对象版本读取和删除的 S3 兼容服务。迁移时核对对象、版本映射和 D1 索引，见下方第 6 节。R2 因付款方式和费用硬停要求暂缓，仅保留本地模拟器。CloudBase 和租用服务器暂不作为默认方案。

按每份完整 ZIP 100 MB 估算，七份独立文件约 700 MB，十人约 7 GB。实际还要计入共享基线、增量、回收站、历史版本和未完成上传。应用侧 5 GiB 总量限制不能保证零账单。若无法确认超额停用且不产生费用，保持官方服务关闭。试点还要验证大陆网络下的上传、下载和恢复。

## 技术参考

- [同步协议与恢复规则](CLOUD-SYNC-DESIGN.md) 记录账户、主源、分支、版本顺序和故障示例。
- [Windows 内置服务器](LOCAL-SYNC-SERVER.md) 记录证书、目录、旧账户迁移与实机验收。
- [Worker 运行说明](../worker/cloud-sync/README.md) 提供具体命令和本地模拟方法。

### 官方云上线前提

- **当前 B2 路线的开放条件**：Cloudflare Worker 处理认证和同步接口，D1 只存账户、版本、上传清单等元数据；完整/增量 ZIP 对象存入私有 Backblaze B2。B2 桶、访问密钥、保守费用上限、七天未完成 multipart 清理规则和虚构 ZIP 往返验证完成前，不开放数据路由。R2 因需要付款方式且无法提供所需的费用硬停而不作为本次对象存储。
- **首阶段只用邮箱验证码**：使用已经验证送达的网易 163 SMTP。手机号/SMS 当前不可用；设置页应保留入口并明确显示“暂不可用”，不购买或配置短信服务，也不启用 `VITE_CLOUD_SYNC_PHONE_OTP_ENABLED`；不要让短信阻塞 B2 和邮箱试点。
- **身份绑定由用户选择**：首阶段邮箱 OTP 登录；以后是否绑定手机号由用户自行决定。未绑定的邮箱和手机号是两个独立账户；只有用户主动验证并绑定后才进入同一账户，绝不自动合并数据。账号不存密码。
- **恢复与多设备边界**：每账户共七个恢复点（即时同步、五个定时点、一个用户指定备份）；定时点使用北京时间 00:00/12:00，云端删除进入 30 天回收站。切换主源或应用云端数据时比较版本并处理分支；副设备应用前必须先导出本机 ZIP 快照。

当前 Cloudflare Worker 已部署定时触发器，但远端仍保持无公开 URL、无 Preview URL、无 route 和 `CLOUD_SYNC_MODE=disabled`；定时处理器因此空转。仅官方云按以下顺序推进：B2 控制台与私有桶 → Worker B2 凭据和费用/生命周期设置 → 虚构 ZIP 端到端验证 → 邮箱 OTP 远端路由与 App 小规模试点。手机号验证单独延期。

> B2 对象安全补充：代码与测试加入了迁移 `0011_b2_object_versions.sql`，将上传完成时返回的对象版本 ID 保存到 `snapshot_uploads.object_version_id`。B2 下载、永久删除与删除后确认都按该 ID 定位具体对象版本；缺少版本 ID 时拒绝读取/清理，并保留配额。生产 D1 已应用到 `0012`；B2 桶与凭据仍未创建/配置。

## 1. 当前架构与文件边界

云同步是用户主动开启的额外副本，不替代本地数据库。同步关闭、网络中断或云服务停用时，日记等本地功能必须照常工作。

| 路径 | 职责 |
| --- | --- |
| `worker/cloud-sync/src/index.js` | Worker 入口、路由、认证模式开关 |
| `worker/cloud-sync/src/emailDelivery.js` | Worker SMTP OTP 发送适配器；465 隐式 TLS，587/2525 STARTTLS |
| `worker/cloud-sync/src/uploads.js` | ZIP 分块校验、对象存储 multipart 状态机和过期清理 |
| `worker/cloud-sync/src/objectStorage.js` | B2 S3 兼容远端适配器；本地仍使用 R2 模拟器 |
| `worker/cloud-sync/src/quota.js` | 项目级存储预留和通用读写计数 |
| `src/features/cloudSync/cloudSyncClient.ts` | App 侧传输客户端；令牌由调用方临时注入，ZIP 上传分块与下载校验清单按 Worker 协议传输 |
| `src/features/cloudSync/cloudSnapshotUpload.ts` | 对完整 ZIP 两遍流式计算分块摘要并上传；检查点由调用方持久化，失败后复用会话重传 |
| `src/features/cloudSync/cloudSnapshotCheckpoint.ts` | 校验并持久化账户/设备绑定的活动上传检查点；不含会话令牌或记录内容 |
| `src/features/cloudSync/cloudBackupData.ts` | 从本机数据库、偏好白名单和助手会话采集完整 `BackupPayload`，不发起网络请求 |
| `src/features/cloudSync/cloudSyncOutbox.ts` | 合并读取 SQLite/Dexie 与 localStorage 待同步项，并按变更 ID 确认 |
| `src/features/cloudSync/cloudSyncChangeArchive.ts` | 将 outbox 批次编码为带版本信封的 ZIP；图片沿用 ZIP 媒体文件，不内联到请求 JSON |
| `src/features/cloudSync/cloudRecoveryPointRestore.ts` | 按服务端 revision 下载并验证完整基线与连续增量；可安全恢复或组装成独立完整 ZIP |
| `src/features/cloudSync/cloudSyncPush.ts` | 校验主设备、代次和 revision，按批上传并只确认服务器完成的变化 |
| `src/features/cloudSync/CloudSyncAutoSyncProvider.tsx` | App 根层的主源自动推送；仅在用户启用且会话有效时订阅本地变更、联网/焦点恢复和 30 秒轮询，手动操作期间暂停 |
| `src/features/cloudSync/cloudSyncPull.ts` | 有界下载连续批次并校验 ZIP、分块与 revision 信封；识别本机同记录待同步分支 |
| `src/features/cloudSync/cloudSyncMerge.ts` | 生成纯数据合并计划；重复记录要求选择本机或云端，支持数据、删除、偏好和助手会话 |
| `src/features/cloudSync/cloudSyncApply.ts` | 导出完整本机 ZIP 并等待保存确认后，才允许进入应用回调 |
| `src/features/cloudSync/cloudSyncLocalApply.ts` | 在数据库事务中应用云端改动并清理回声 outbox；偏好和助手数据走本机存储适配器 |
| `src/core/db/cloudOutbox.ts` | 本地待同步标记契约；每条记录最多一条标记，上传载荷读取当前本机记录 |
| `worker/cloud-sync/src/index.js` | 精确 Origin 白名单、CORS 预检和 Worker 路由；CORS 不替代 Bearer 会话认证 |
| `worker/cloud-sync/migrations/` | D1 正向迁移 |
| `worker/cloud-sync/package.json` | Worker 独立依赖和适配器测试命令 |
| `worker/cloud-sync/test/local-upload-smoke.mjs` | 虚构 ZIP 的本地上传冒烟流程 |
| `worker/cloud-sync/wrangler.jsonc` | 远端 Worker 配置；绑定 APAC D1，`workers_dev` 与 Preview URL 关闭、无 route，Cron 每日 04:00/16:00 UTC 运行；云同步仍为 `disabled`，B2 凭据未设置 |
| `worker/cloud-sync/wrangler.local.jsonc` | 本地专用 D1/R2 模拟器配置 |
| `worker/cloud-sync/wrangler.auth-preview-migrations.jsonc` | 认证端到端测试专用 D1 迁移配置；只指向隔离测试库，不是 Worker 部署配置 |
| `docs/CLOUD-SYNC-DESIGN.md` | 产品边界、账户/设备/分支及七个恢复槽设计 |

现有 PWA 与 Web Push Worker 不在本目录，也不得在本目录配置中覆盖它们。

当前远端 D1 使用 `--location=apac` 创建，确认位置为 APAC；迁移已应用到 `0012`，账户、上传和验证码记录均为 0。Worker 已部署，`workers_dev=false`、Preview URL 关闭且没有 route，无公开请求可达。每日 Cron 已配置并部署为 `0 4,16 * * *`（北京时间 12:00 与 00:00）；当前 `CLOUD_SYNC_MODE=disabled`，处理器会立即返回，不读写 D1 或对象存储。远端没有对象存储 binding、B2 桶/凭据或日志。Cloudflare 将 `--location` 定义为位置提示而非固定机房或数据驻留保证；任何真实用户数据试点前，都要重新评估数据位置、服务可达性与用户告知。

```text
当前已实现：本地调用方 → CloudSync Worker → 本地 D1 + 本地 R2 模拟器
后续目标：App 本机数据库 → 持久化 outbox / ZIP → CloudSyncProvider → Cloudflare Worker → D1 元数据 + 私有 B2 完整 ZIP 对象
```

当前 Worker 支持完整 ZIP 恢复点，以及独立增量 ZIP 批次的上传、账户范围索引、版本连续性检查、清单读取和对象流式下载。增量对象不会进入七个恢复槽或回收站；批次断档或遇到完整快照造成的版本跳跃时，接口要求客户端先比较完整恢复点。App 根层的主源自动推送在用户启用且会话有效时运行：本地变更延迟约 1.2 秒触发、每 30 秒轮询，并在联网或页面恢复焦点时重试；设置页手动上传、恢复或切换操作期间暂停。App 侧首次快照基线合并、有限批次下载/校验、同键分支规划和安全应用构件已实现。无游标副设备选择最新的同代次完整快照，将其中可识别的记录、偏好和助手会话作为合成云端 upsert，与本机现有内容一起规划；快照里缺少的键不推断为删除，删除只由后续增量 tombstone 表达。副设备在写入前必须把完整本机 ZIP 导出到文件；浏览器或分享平台仅启动保存时仍要求用户确认。数据库变更会在同一事务内写入记录、硬删除和清理对应 outbox；偏好与助手会话随后写入，不在云端应用时制造反向 outbox。跨 SQLite/IndexedDB 与 localStorage 无法组成同一事务；任何中途失败都不推进同步游标，可从已导出的本机 ZIP 恢复。

## 2. 不可破坏的数据安全规则

1. **本地先保存**：任何同步请求都发生在本机数据事务成功之后；网络错误不能回滚本机数据。
2. **默认关闭**：生产配置中的 `CLOUD_SYNC_MODE` 保持 `disabled`。没有登录会话、没有用户主动启用时，不能上传用户数据。
3. **账户由认证确定**：生产接口从已验证会话解析内部 `accountId` / `deviceId`；绝不信任客户端 body 中的账户归属字段。
4. **恢复点不原位覆盖**：新上传先作为独立会话和临时对象；分块、清单、对象长度验证全部通过后才登记完成。失败只能留下待清理临时对象，不能损伤旧恢复点。
5. **失败关闭**：D1 无法写操作计数、额度到达应用上限、会话状态不一致时，不继续调用对象存储写入。
6. **传输完整性**：上传时每块按 SHA-256 校验；下载前 D1 清单摘要和对象长度、ETag、元数据必须吻合，B2 还要匹配 D1 记录的具体对象版本 ID。详情接口返回有序分块 SHA-256，App 传输客户端在流式下发每块前校验摘要；恢复前还要由 ZIP 读取器校验 CRC32。multipart ETag 不代表整文件 SHA-256。
7. **不记录日记内容**：Worker 日志只记录事件名、HTTP 路径、错误类型等排错字段；禁止写入手机号、验证码、Authorization、ZIP 内容、记录标题或 AI 密钥。
8. **不发布公开桶**：B2 桶必须私有；不开放公开访问，不把对象 URL 当账户权限控制。

### 当前应用额度闸门

- B2 对象总量（已完成加预留）上限：5 GiB。
- Worker 每个 UTC 月最多允许 500,000 次写操作和 5,000,000 次读操作；失败尝试也先计数。
- 这些是应用侧拒绝规则，不是 Backblaze 的账单上限。Backblaze 当前公开说明 B2 首 10 GB 存储免费，并提供按存储、下载、交易分别设置的每日费用上限；它不是一个覆盖所有账期、所有类别的总费用硬停承诺。开通前必须由用户在账号内设置并核对每日上限，确认超限行为后再决定是否启用。
- Cloudflare Worker 和 D1 仍有各自的账号额度与计费规则；B2 的免费额度不会覆盖 Cloudflare 资源。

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

本地 `.dev.vars` 除长随机 `LOCAL_DEV_TOKEN` 外，还应显式设 `LOCAL_OTP_DEBUG=true`，这样脚本能从本地 Worker 的测试响应读取模拟验证码；此开关只用于本地调试，远端配置不得添加。脚本使用虚构手机号与内存 ZIP，验证设备字段错误不会消耗验证码、验证码单次使用、会话查询/登出和旧测试令牌兼容，再验证损坏分块拒绝、重试幂等、上传完成、取消及额度释放。不读应用数据库，不访问远端 Cloudflare。结束后停止本地 Worker；仅当专用 `.local/cloud-sync-smoke/` 确认只包含该次合成数据时，才清理这个精确目录。

## 4. 本地验证码原型、账号与设备

本地模式支持邮箱/手机号验证码与会话 API，但它只是**本地模拟认证**：不连接邮件或短信供应商、不建立真实用户账号。设置页已接入邮箱/手机号选择、账户身份列表和登录后验证绑定。邮箱按去空格并转小写规范化，手机号仍须 E.164 格式；旧 `{ phone }` 请求形状暂时兼容。一个账户每种通道最多绑定一个身份；用户先登录，再验证另一身份才能绑定。未绑定的邮箱和手机号分别创建两个账户；已属于另一个账户的身份会拒绝绑定，不自动合并账户、设备或备份数据。D1 只保存带通道区分的 HMAC 身份键，不保存邮箱、手机号或验证码明文。身份映射与验证码通道由 `0008_account_identity_channels.sql` 建立。

`emailDelivery.js` 提供 SMTP 发送器：465 使用隐式 TLS，587/2525 使用 STARTTLS；默认端口为 587。Cloudflare Worker 出站端口 25 被禁止。远端 OTP 代码路径只接受邮箱，写入验证码摘要后才发送；发送失败会立即消费该挑战，但仍保留限流计数。邮件发送方会收到用户邮箱和验证码，D1 不保存明文验证码。Worker 已配置网易 SMTP 主机 `smtp.163.com` 和端口 `465`，生产发件人、用户名和客户端授权码 Secrets 已配置。2026-12-07 用户确认收到一封验证码邮件；随后在本机 Wrangler Worker 上绑定隔离远端 D1，完整验证了请求验证码、登录、会话、设备登记、登出和旧会话拒绝，并清理了测试行。此验证未调用生产 Worker；生产模式闸门仍关闭。生产 D1 schema 现已应用到 `0012`，但这不代表生产认证入口已启用。开放生产认证前仍需审查会话生命周期、密钥配置和端到端路由。

**2026-12-07 隔离认证链路验证**：第一次远端预览请求因本机 HMAC 密钥没有进入远端 Worker 而在写库/发信前失败；测试 D1 当时仍为零行，也没有把这些随机密钥上传到 Cloudflare。随后改为本机 Wrangler Worker、仅将 `DB` 绑定到 `starburst-cloud-sync-auth-preview`（D1 `remote: true`），在本机加载测试 HMAC 密钥和本地调试 OTP。请求验证码、验证登录、读取会话、登记设备、登出及确认旧会话被拒绝均通过；验证码和令牌没有输出。测试后删除了本次创建的验证码、账户、设备和会话行，复核计数均为零，保留测试库 schema。这个结果验证了认证逻辑与隔离远程 D1 的交互，不代表远端 Worker 认证入口已通过或启用；生产 Worker 仍关闭。生产 D1 的迁移状态见 §6。以后运行同类本机 Worker + 远程 D1 测试时，Wrangler 配置需在 `secrets.required` 声明本机密钥名称，服务只监听 `127.0.0.1`，并显式绑定认证测试库。

#### 无自有域名的小规模邮件试点

小规模邮件试点使用用户已有的网易邮箱。SMTP 用户名和发件地址使用邮箱地址，密码使用客户端授权码，不能使用网页登录密码；Worker 的 `EMAIL_SMTP_PASSWORD` 只能作为 Wrangler Secret 保存，绝不能放进 App、仓库或聊天。2026-12-07 已从 Cloudflare 临时预览向发件邮箱发送一封测试邮件，用户确认实际收到；测试后删除了临时预览 Secrets，生产 Secrets 保留。网易可能限制异常登录或发送频率，因此这次单封送达不能证明长期送达率或生产认证流程已就绪。生产 Worker 入口仍关闭。

远端邮箱验证码每日全局硬上限为 50 次，按北京时间自然日计数，午夜重置。D1 通过单条原子 UPSERT 预留额度；达到上限后在 SMTP 调用前返回 429，不排队、不补发。为守住上限，额度按“已预留的发送尝试”计数，SMTP 失败或后续写入失败也不返还；这可能少用当日额度，但不会因重试超发。`0009_email_otp_daily_quota.sql` 建立计数表；认证路由仍受全局远端关闭闸门保护。

备用路线：

| 路线 | 适用范围 | 限制 / 重新尝试条件 |
| --- | --- | --- |
| 自有域名 + SMTP 服务商（如 Brevo） | 有 DNS 控制权后作为正规发件方式 | 需认证域名；日额度外可能排队，验证码队列必须由应用硬上限保护 |
| Cloudflare Email Service | 当前可用于向账户预先验证的收件地址做内部测试 | 免费发送仅限已验证收件地址；面向任意用户发信需要 Workers Paid 并接入自有域名。SMTP 隐式 TLS 465 现在由同一发送器支持 |
| 保持本地模式 | 未完成邮件投递验证或试点停止时 | 不提供远端邮箱注册；本地 mock 登录只用于开发与合成测试 |

生产 App 邮箱登录入口默认关闭，只有邮件发送接入和远端认证路由完成后才设置 `VITE_CLOUD_SYNC_EMAIL_OTP_ENABLED=true`。手机号按钮仅在开发模式或显式设置 `VITE_CLOUD_SYNC_PHONE_OTP_ENABLED=true` 后启用；生产短信服务目前不可用。邮箱/手机号输入只暂存在页面状态。本地模拟 OTP 不发送真实邮件或短信，也不改变远端关闭状态。设备 ID 是本机随机 UUID，单独保存在 `localStorage`、不随用户备份导出；云同步启用开关与上传检查点保存在 `cloudSyncState` 本机状态表，也不随备份迁移；若设备 ID 存储不可用就停止登录，不临时生成会变化的 ID。旧 `LOCAL_DEV_TOKEN` 仍供既有本地烟测使用，不能复制到 Cloudflare 或 App。平台令牌存储现状：Android 使用 Android Keystore AES-GCM；Electron 使用系统 `safeStorage` 并只在安全后端可用时读写加密令牌；浏览器/PWA 只保存在当前页面内存。任何平台都不把云会话令牌写进 localStorage，明文回退不可用。

当前 Worker 身份 API：

| 路由 | 行为 | 限制 |
| --- | --- | --- |
| `POST /v1/auth/otp/request` | `{ channel, identifier }` 请求邮箱或手机号本地模拟验证码；旧 `{ phone }` 仍兼容。SMTP 发信代码已接入认证模块，但当前路由入口仍关闭远端模式 | 6 位、5 分钟有效、60 秒后可重发、每身份每滚动小时 5 次、每 IP 每小时 20 次；仅本地调试开关打开时响应才带 `debugCode` |
| `POST /v1/auth/otp/verify` | 校验挑战/验证码/设备信息，按身份映射查找或创建账户并签发随机 bearer 会话 | 最多 5 次错误尝试，验证码一次性；设备 ID 必须是调用方提供的 UUID |
| `GET /v1/auth/identities` | 返回当前账户已绑定的通道与主身份标记 | 不返回邮箱、手机号或 HMAC 身份键 |
| `POST /v1/auth/identities/link/request` | 当前登录会话为待绑定身份请求本地模拟验证码 | 每账户每通道最多一种身份 |
| `POST /v1/auth/identities/link/verify` | 验证挑战后将该身份关联到当前账户 | 身份已属于其他账户时拒绝，不自动合并账户 |
| `GET /v1/auth/session` | 返回当前账户、设备与会话过期时间 | 不返回手机号或会话令牌 |
| `POST /v1/auth/logout` | 立即撤销当前 OTP 会话 | 旧固定本地测试令牌不可撤销；真实 OTP 会话可撤销 |

本地测试用带通道域分隔的 HMAC 摘要查找邮箱/手机号身份与限流 IP；验证码也只存 HMAC，随机 bearer 令牌只存 SHA-256。`EMAIL_LOOKUP_HMAC_KEY`、`PHONE_LOOKUP_HMAC_KEY`、`IP_RATE_LIMIT_HMAC_KEY`、`OTP_CODE_HMAC_KEY` 可独立配置；本地未配置时由 `LOCAL_DEV_TOKEN` 派生。未来任何远端启用都必须先配置独立随机 Secret，不能沿用本地 fallback。D1 触发器在写入事务内再次执行限流，避免并发请求绕过应用预检查。App 登录协调器还会核对验证码响应的 `deviceId` 与本机持久设备 UUID 一致；不一致时不保存服务器会话令牌。

正式接入前仍必须实现并单独审查：

- 长期稳定发信应选 SMTP 服务商并完成自有发件域验证、配置服务器端凭据；网易邮箱只作为小规模试点候选，投递与账户可用性不作长期保证。真实短信供应商、费用、模板与签名仍未接入；当前手机号通道没有短信发送适配器，不能用于真实验证。
- 网易邮箱试点应先由账户所有者开启 SMTP 并生成客户端授权码，在所有者控制的测试收件箱验证；之后再审查并显式开放远端邮件入口。若 SMTP 不通或投递不稳定，回退到上表的自有域名服务或本地模式。
- Worker 远端模式的邮件/短信发送、OTP 消费、账户会话签发与身份绑定仍须针对真实服务商单独审查。
- 每次请求校验会话、账户、设备和权限；Token 只能放在 Cloudflare Secret 或安全的本机凭据存储里，不能写进 `VITE_*`、源码或日志。
- 账户设备列表、当前主源和 `sourceEpoch`；切主源必须使旧主源代次失效。
- 变更级同步使用持久化 outbox、`changeId` 幂等键、`baseRevision` 冲突检测和明确的本机分支处理。ZIP 只作为完整恢复点，不能拿每次全库 ZIP 冒充增量同步。

在上述能力没有完成前，远端数据路由保持关闭，不得让真实用户登录或上传真实记录。生产 D1 `starburst-cloud-sync-pilot` 已应用 `0001` 至 `0012`；隔离认证预览 D1 已应用 `0001` 至 `0009`，仅供假数据验证。本地测试通过不代表可以开启路由。

## 5. Cloudflare 资源创建、迁移与部署闸门

创建资源或运行任何 `--remote` 命令前，先执行 `wrangler whoami` 确认账号，并在控制台核实账号、D1 位置、B2 区域、实际免费额度与消费限制。创建 D1 时，对中国用户的试点可指定 `--location=apac`，但这不是驻留保证。记录资源归属及结果，不记录 Token。

远端资源只允许使用项目独立名称，至少分开试点与正式环境；D1 数据库和 B2 桶不能与 Web Push、AI 代理或其他项目共用。B2 保持私有，Worker 默认模式保持 `disabled`。

### 计费前检查

即使 B2 首 10 GB 存储免费，Cloudflare Worker / D1 与 B2 超出额度的计费仍需分别核查。应用中的 5 GiB / 读写次数上限不是平台费用上限。继续前必须确认：

- B2 免费额度如何按当前账号结算，容量和下载是否按月平均值计算；
- B2 官方每日费用上限覆盖存储、下载和 A/B/C 类交易，但不覆盖 D 类交易；上限更新最长可能延迟 10 分钟。因此它不是可验证的全账户“绝对零账单”开关。开通前要在控制台核实具体上限值和账户付款要求；未设上限时账户用量不受限；
- Workers、D1 各自超限时的真实行为，以及 Cloudflare 是否需要支付方式；
- 短信、域名、日志等其他成本是否为零或另有预算。

如果平台不能证明费用上限覆盖预期计费项，先不启用真实云同步；即使开通免费试点，也保留 `CLOUD_SYNC_MODE=disabled`。不得自行切换付费 Workers 计划。

**2026-12-05 选型更新**：Cloudflare R2 开通需要账户主支付方式，且当前消费管理不覆盖 R2，因此这次将对象存储适配目标改为 B2；Cloudflare 仍只承载 Worker 与 D1。Backblaze 公开价格页写明首 10 GB 存储免费，B2 提供分类每日费用上限；这仍不等于可验证的全账户账单绝对封顶。开通前需在控制台逐项核对。资料：[B2 定价](https://www.backblaze.com/cloud-storage/pricing)、[B2 Caps & Alerts](https://www.backblaze.com/docs/en/cloud-storage-create-and-manage-caps-and-alerts)、[Cloudflare R2 结算要求](https://developers.cloudflare.com/r2/get-started/) 和 [Cloudflare Spend Management 范围](https://developers.cloudflare.com/billing/manage/spend-management/)。

### D1 与 Worker 变更

1. 每份 D1 迁移先在独立本地状态应用，并用假数据验证。
2. 迁移采用可前滚兼容的增量改动；删除列、清空表、重建数据或不可逆迁移必须另行评审与授权。
3. 远端迁移前核实数据库名/ID和当前迁移状态，按 Cloudflare 支持的方式做恢复点；不得因为 Wrangler 交互提示而盲目确认。
4. Worker 部署先核对 diff、资源绑定和 Secret 名称，再执行 dry-run；生产部署需独立确认并在部署后检查 `/health`、日志、绑定及默认关闭状态。
5. Worker 回滚不等于 D1 回滚。schema 迁移必须与新旧 Worker 兼容，不能依赖部署撤回恢复已删数据。

远端配置中的 D1 ID 指向 APAC 试点库；本地配置中的 ID 是本地占位符。Cloudflare Workers 账号当前保持 Free 计划，生产 Worker 关闭 `workers_dev` 和 Preview URL 且没有 route，因此没有公开入口；日志关闭，Cron 已部署但在 `CLOUD_SYNC_MODE=disabled` 时空转。不要为了部署而开通付费计划或启用数据路由。B2 的 S3 兼容 multipart 接口已由 mock 测试覆盖，但还未连接真实 B2 账户；启用前必须创建私有桶、配置七天未完成分块清理规则并用非敏感合成文件进行端到端验证。B2 的普通 key 删除会创建删除标记而保留旧版本，因此本地 Worker 已改为记录 `versionId` 并按版本读取/永久删除；生产 D1 已应用 `0001` 至 `0012`，状态与恢复点见 §6。生命周期规则只用于中止未完成的大文件上传；不要配置会在 30 天内清除仍受回收站或恢复点引用的对象版本的规则。

## 6. 服务结构与迁移记录

### 运行时边界

```text
调用方
  └─ Cloud Sync Worker（认证入口、配额检查、上传会话、快照 API）
       ├─ D1：上传状态、账户索引、分块 SHA-256、用量预留
       └─ ObjectStorage 接口
            ├─ 本地测试：Wrangler R2 模拟器
            └─ 计划远端：Backblaze B2 S3 API（单个对象 = 一份完整 ZIP）
```

服务商差异应限制在 `worker/cloud-sync/src/objectStorage.js`、Wrangler 绑定和部署密钥；快照协议及 D1 元数据不依赖 B2 SDK。迁移到其他 S3 兼容服务时，应能只替换对象适配器与 endpoint/region/credentials。Cloudflare Worker 和 D1 仍需单独迁移，不能只搬对象桶。

### 当前 Worker API

所有 `/v1/*` 路由当前只允许本地模式。`/v1/auth/otp/request` 与 `/v1/auth/otp/verify` 是本地模拟公开路由；其余路由接受本地 OTP 会话或兼容旧烟测令牌。跨域白名单严格匹配 `APP_ALLOWED_ORIGINS`，不支持通配符和 `null` 来源；预检只允许实际使用的 HTTP 方法/请求头，下载响应只暴露 ETag 与快照校验头。CORS 不能代替登录认证，远端 API 仍然关闭。

| 路由 | 读写对象 | 作用 |
| --- | --- | --- |
| `GET /health` | Worker | 健康状态，不返回账户资料 |
| `POST /v1/auth/otp/request` | D1 + SMTP（仅远端邮箱路径） | 本地为模拟验证码；远端邮箱 OTP 已在隔离测试库验证，但生产 Worker 路由仍关闭；短信未接入 |
| `POST /v1/auth/otp/verify` | D1 | 按身份映射验证 OTP 并创建/复用账户，签发会话令牌 |
| `/v1/auth/identities/*` | D1 | 列出身份、验证后绑定邮箱或手机号；不执行账户合并 |
| `GET /v1/auth/session` | D1 | 查看当前会话账户/设备/过期时间 |
| `POST /v1/auth/logout` | D1 | 撤销当前 OTP 会话 |
| `GET /v1/devices` | D1 | 返回账户设备、主源、sourceEpoch 和远端 revision |
| `POST /v1/devices/primary` | D1 | 当前设备按用户已查看的 sourceEpoch/revision 条件申请主源 |
| `POST /v1/devices/{deviceId}/revoke` | D1 | 撤销同一账户的非当前、非主源设备及其全部会话；设备行保留为历史记录 |
| `GET /v1/quota` | D1 | 项目级空间预留和读写计数 |
| `POST /v1/uploads` | D1 + 对象存储 | 仅当前主源可基于 sourceEpoch/baseRevision 预留并启动完整快照上传 |
| `POST /v1/sync/batches/uploads` | D1 + 对象存储 | 仅当前主源创建以 `instant` 为占位槽的独立增量 ZIP 上传 |
| `GET /v1/sync/batches?afterRevision={n}` | D1 | 返回账户范围的批次索引；版本断档时返回 `409 full_snapshot_required` |
| `GET /v1/sync/batches/{id}` | D1 | 返回增量对象清单和有序分块摘要 |
| `GET /v1/sync/batches/{id}/download` | D1 + 对象存储 | 验证对象信息后流式返回增量 ZIP，不暴露对象 URL |
| `GET /v1/recovery-points` | D1 | 列出即时点和当前保留窗口内的定时恢复点 |
| `GET /v1/recovery-points/{id}` | D1 | 返回恢复点引用的完整 ZIP 基线、source epoch 与 revision 边界 |
| `GET /v1/recovery-points/{id}/batches?afterRevision={n}` | D1 | 分页返回被该恢复点引用的连续增量 ZIP 清单；revision 缺失时拒绝恢复 |
| `PUT /v1/uploads/{id}/parts/{n}` | D1 + 对象存储 | 校验并写入一个分块 |
| `GET /v1/uploads/{id}` | D1 | 查询上传状态 |
| `POST /v1/uploads/{id}/complete` | D1 + 对象存储 | 完成 ZIP 对象，核对 B2 对象版本 ID、长度与元数据后才记为可恢复 |
| `DELETE /v1/uploads/{id}` | D1 + 对象存储 | 取消未完成上传；不删除完成快照 |
| `GET /v1/snapshots` | D1 | 只列当前会话账户的已完成快照，最多 100 条 |
| `GET /v1/snapshots/trash` | D1 | 列出被槽位轮换替换、尚在 30 天回收期的备份 |
| `GET /v1/snapshots/{id}` | D1 | 返回分块清单和 manifest，供客户端下载后校验 |
| `GET /v1/snapshots/{id}/download` | D1 + 对象存储 | 校验账户、状态、B2 对象版本 ID、长度、ETag 和对象元数据后流式返回 ZIP |
| `GET /v1/snapshots/trash/{id}` 与 `/download` | D1 + 对象存储 | 在回收期内读取旧恢复点；过期或跨账户访问均拒绝 |

上传创建时，D1 触发器原子校验设备仍为当前主源且版本与账户一致；完成时再次校验，只有基于当前 revision 完成的快照才会推进 revision。上传期间发生切主源或另一备份先完成时，迟到的上传会返回 409，留在临时状态并按过期清理，不会出现在恢复点列表。

七个恢复槽由即时点、五个定时逻辑点和一个手动完整 ZIP 组成。逻辑点引用一个完整 ZIP 基线和连续增量 revision，不复制 ZIP 字节。新完整 ZIP 校验并登记成功时，物理完整 ZIP 槽位指针会原子切换；被替换的旧 ZIP 进入 30 天回收站。增量 ZIP 写入独立批次表，不触发物理槽位轮换、不进入用户回收站。对象到期后 Worker 先在 D1 取得短期清理租约并确认没有活动恢复点引用，再按 B2 `object_version_id` 永久删除精确版本并复核该版本已不存在，最后标记 purged、释放额度；R2 测试适配器继续按 key 操作。缺少 B2 版本 ID 或任何存储/D1 错误都会保留数据库记录和额度，不会提前算作释放。新完整快照成为基线后，覆盖范围内的增量批次会标记为退役；只要恢复点仍引用它们就不会清理。Cron 已部署为 `0 4,16 * * *`，分别对应北京时间 12:00 与 00:00；当前远端处于 `disabled`，所以定时处理器立即返回，尚未生成远端定时恢复点。

下载路由不把对象 URL 暴露给客户端。App 传输客户端已在流式下发前验证分块 SHA-256；ZIP CRC32 验证、本机快照安全闸和恢复 UI/数据库导入已经连接。逻辑恢复点由完整 ZIP 基线和连续 revision 增量构成；App 先对每个对象执行分块摘要和 ZIP 校验，再核对 sourceEpoch、baseRevision、目标 revision 与 ZIP 元数据。链条完整后才要求保存本机全量 ZIP，随后替换本机全量数据；任一段缺失、错序或坏记录都在本机写入前拒绝。下载逻辑恢复点时，App 将验证后的链在本机组装为带目标 revision 标记的独立完整 ZIP，不修改云端或本机数据。旧 Worker 若尚无恢复点列表接口，App 仍显示原有完整 ZIP 快照。

App 客户端位于 `src/features/cloudSync/cloudSyncClient.ts`：调用方提供 HTTPS Worker 地址及当前会话令牌，客户端不保存令牌；下载接口先读 manifest，再流式读取 ZIP，每个 8 MiB 分块校验通过后才发给下游，并核对总长度、ETag 和 manifest。`readBackupZipStream` 可直接读取该流，并在返回数据前核对 ZIP 目录结束记录、归档清单和每个文件 CRC32；云端 ZIP 还会在 `backup.json.cloudSync` 写入生成时间、主源代次和 revision 边界，恢复前核对服务端 revision；旧 ZIP 仍可读取。未完成上传检查点记录此标记版本，新版本能精确重建新 ZIP；没有标记的旧检查点继续以旧字节续传。`cloudSyncRestore.ts` 提供完整本机 ZIP 快照闸门，并要求浏览器下载 / iOS 分享由调用方获得用户保存确认；`cloudRecoveryPointRestore.ts` 按服务端连续 revision 顺序验证完整基线和增量，并在所有对象验证后才进入相同快照闸门，也可将验证后的逻辑点组装成独立完整 ZIP。设置页已接入邮箱/手机号登录与绑定、设备撤销、云端 ZIP 查看/保存/整库恢复、逻辑恢复点恢复和下载、副本同步；跨数据库与 localStorage 无法提供单事务回滚，失败时游标不前进，用户可用刚保存的本机 ZIP 恢复。邮箱 SMTP Secret 已配置，隔离远端 D1 的邮箱 OTP 链路已通过本机 Worker 验证；生产 D1 schema 已到 `0012`，目前账户、上传和验证码记录为 0。Worker 已部署但没有公开入口，云同步仍为 `disabled`；Cron 已配置但空转。手机号验证码、B2 桶/凭据、生产 HMAC secrets 和 App Worker 地址仍未配置。

### D1 数据与对象映射

| 表 | 内容 | 迁移注意事项 |
| --- | --- | --- |
| `snapshot_uploads` | `account_id`、恢复槽标记、对象 key 与 B2 `object_version_id`、上传状态、ZIP 字节数、分块摘要、manifest、ETag、时间戳 | `id` 同时作为快照 ID；只有 `status='completed'` 可列出/下载；跨服务迁移保持 ID 与 `object_key` 不变；迁移 0011 为对象版本 ID 增加可空列 |
| `snapshot_recovery_slots` | 完整 ZIP 的物理槽位指针 | 上传完成后由 D1 触发器原子替换；旧 ZIP 保留在回收站 30 天；定时逻辑点另由下一表管理 |
| `cloud_recovery_points` | 即时点与定时点的基线 ZIP、source epoch、目标 revision、捕获时间引用 | 不含用户记录；定时恢复点再按 revision 范围读取连续增量，活动引用会阻止基线/增量对象清理 |
| `snapshot_upload_parts` | 每个分块编号、SHA-256、大小、ETag 和上传锁状态 | 仅上传中恢复需要；完成后用于审计上传过程，不保存 ZIP 字节 |
| `account_storage_usage` | 已完成对象和预留空间累计值 | 当前是单实例试点额度表；正式多账户额度需要按账户建模 |
| `monthly_storage_operations` | UTC 月份下读写尝试计数 | 是应用闸门，不是云服务账单记录 |
| `cloud_accounts` | 账户 UUID、主身份通道和 HMAC 键、创建/最近认证时间 | 不保存邮箱或手机号明文；只在本地认证原型创建 |
| `cloud_account_identities` | 账户与邮箱/手机号通道的 HMAC 身份映射 | 通道/身份唯一；每账户每通道最多一种；只在本地认证原型使用 |
| `otp_challenges` | 身份通道与 HMAC 键、验证码 HMAC、限流 IP HMAC、用途、绑定目标、过期/尝试/消费状态 | 真实验证码不落库；触发器在本地 D1 内执行限流；只在本地认证原型使用 |
| `email_otp_daily_quota` | 按北京时间自然日统计已预留的远端邮箱验证码发送额度 | 原子预留、硬上限 50 次/日；发送失败也不返还额度；旧日期在下次预留时清理 |
| `cloud_devices` | 账户与设备 UUID、设备名/平台、首次/最近活动和撤销状态 | 撤销只允许其他非主源设备；主源要先完成比较/同步并切换，当前设备使用退出登录；撤销与切主源通过 D1 条件更新防止并发竞态 |
| `auth_sessions` | 账户/设备、令牌 SHA-256、创建/到期/撤销时间 | 不存 bearer 明文；当前 30 天测试会话，只在本地认证原型使用 |

当前对象 key 格式为 `uploads/{accountId}/{snapshotId}.zip`。备份数据只在对象存储里作为完整 ZIP；D1 记录其索引和校验清单。Worker 本地迁移 `0010` 新增逻辑恢复点索引和对象清理租约；仅凭连续 revision 找出增量链，D1 不存 ZIP 内容。本地迁移已建立账户设备主源版本、七槽指针、回收站、增量批次、双身份映射、邮件验证码每日限额和恢复点索引。

2026-12-07 为邮箱 OTP 端到端验证新建隔离 D1 `starburst-cloud-sync-auth-preview`，位置设置为 APAC 提示；`0001` 至 `0009` 已全部应用。其数据库 ID 只记录在 `wrangler.auth-preview-migrations.jsonc`，该文件没有 Worker 部署设置。测试库目前只有 schema 和 D1 迁移记录，没有账户、验证码、设备或备份数据。生产 D1 `starburst-cloud-sync-pilot`（`4909e147-4b3d-4d02-a9d2-208d04d50098`）于 2026-12-07 应用 `0002` 至 `0011`；`wrangler d1 migrations list --remote` 复核为无待迁移，SQLite 只读核对共列出 15 张表（含 D1 迁移表和 Cloudflare 内部 `_cf_KV` 表）。迁移前创建的 Time Travel bookmark 为 `00000006-00000000-0000513a-835328dfb5167efef10ca630dc030405`。迁移后只读核对确认 `cloud_accounts`、`auth_sessions`、`otp_challenges`、`cloud_devices`、`cloud_recovery_points`、`snapshot_uploads`、`snapshot_upload_parts`、`cloud_change_batches` 均为 0 行；迁移只改变 schema，没有写入用户资料或备份。

### 配置与凭据清单

| 配置 | 存放位置 | 当前状态 |
| --- | --- | --- |
| `CLOUD_SYNC_MODE` | Wrangler var | 远端 `disabled`；本地测试 `local` |
| `VITE_CLOUD_SYNC_EMAIL_OTP_ENABLED` | App build var | 默认关闭生产邮箱登录入口；接好真实邮件服务后显式开启 |
| `VITE_CLOUD_SYNC_PHONE_OTP_ENABLED` | App build var | 默认关闭生产手机号登录入口；只有短信服务和 Worker 路由准备好后才能开启 |
| `OBJECT_STORAGE_PROVIDER` | Wrangler var | 远端为 `b2`，本地为 `r2` |
| `B2_ENDPOINT` / `B2_BUCKET` / `B2_REGION` | 未来 Wrangler vars | 未设置；尚无 B2 桶 |
| `B2_KEY_ID` / `B2_APPLICATION_KEY` | 未来 Wrangler secrets | 未设置；不得写入 Git 或前端环境变量 |
| `LOCAL_DEV_TOKEN` | 忽略的 `.dev.vars` | 只用于回环地址的合成数据测试 |
| `LOCAL_OTP_DEBUG` | 忽略的 `.dev.vars` | 仅本地显式开启时将模拟验证码回显给烟测；不能放到远端配置 |
| `EMAIL_LOOKUP_HMAC_KEY` / `PHONE_LOOKUP_HMAC_KEY` / `IP_RATE_LIMIT_HMAC_KEY` / `OTP_CODE_HMAC_KEY` | 未来 Wrangler secrets | 本地原型缺省从 `LOCAL_DEV_TOKEN` 派生；远端正式认证必须分别配置独立密钥 |
| `EMAIL_SMTP_HOST` / `EMAIL_SMTP_PORT` | Wrangler vars | 已设为 `smtp.163.com` / `465`；465 使用隐式 TLS，587/2525 使用 STARTTLS |
| `EMAIL_FROM_EMAIL` | Wrangler secret | 已在生产环境配置；值不记录在文档或仓库 |
| `EMAIL_SMTP_USERNAME` / `EMAIL_SMTP_PASSWORD` | Wrangler secrets | 已在生产环境配置；用户名为完整邮箱地址，密码为网易客户端授权码；仅 Worker 运行时可读，绝不放进 App 构建变量；临时预览副本已删除 |
| `APP_ALLOWED_ORIGINS` | Wrangler vars | 远端仅 `https://starburst-recorder.pages.dev` 与 Android `https://localhost`；本地另外允许 Vite 的 `http://localhost:5173`、`http://127.0.0.1:5173` |
| `VITE_CLOUD_SYNC_API` | 本机 `.env.local` / 构建环境 | App 云同步入口使用的 Worker HTTPS 地址；默认空值，未配置时页面明确显示不可连接；不得把 Token 或密钥放进前端变量 |
| D1 数据库名与 ID | `worker/cloud-sync/wrangler.jsonc` | 远端 APAC 试点已建，schema 到 `0012`，当前无用户数据；ID 不是凭据 |

远端 Cron Trigger 已配置并部署，表达式为 `0 4,16 * * *`；`scheduled()` 已允许 `local` 与 `remote` 模式，并按 `controller.scheduledTime` 生成北京时间逻辑恢复点。当前生产变量保持 `CLOUD_SYNC_MODE=disabled`，定时调用立即返回。只有在 B2 桶与凭据、远端 HMAC secrets 和 App API 地址准备完成并验证后，才可把模式切到 `remote`、开放 API 入口并启用 App 端登录；切换前须再次确认对象存储与费用限制，继续保留 B2 七天未完成 multipart 生命周期规则。

### 更换服务商的迁移顺序

1. 暂停写入并保持 Worker `disabled`，记录源/目标账号、区域、桶、D1 迁移版本与对象数量；禁止边写边复制。
2. 导出 D1 元数据和迁移记录；按 `object_key` 将每个完整 ZIP 复制到目标桶，不从 D1 重组归档。
3. 逐对象核对字节数、ETag/服务商校验值，以及 D1 中的分块 SHA-256 清单；客户端下载时再做 ZIP CRC32 校验。
4. 在目标服务应用相同的 D1 schema，迁移账户索引、completed 状态和对象 key；更新 Worker 的对象适配器配置与 secrets。
5. 先在隔离环境跑合成 ZIP 上传、列表、清单、下载逐字节往返；检查旧快照仍能访问后，才考虑切换流量。
6. 用户确认迁移结果前保留源对象和源 D1；出现数量或校验不一致时恢复旧路由，不删除源数据。

目前没有真实 B2 对象或用户快照，因此此流程是迁移操作约定，尚未执行。每次实际迁移都应在本地文档登记日期、源/目标资源名、schema 版本、对象数量和验证结果，绝不记录密钥。

## 7. 提交与阶段验收

- 修改前查看 `git status` 与 `git log -1`；只提交本阶段自己的文件，遵循仓库的 pathspec 提交规则。
- 一个阶段完成并通过检查后单独提交；不得顺手带入其他协作者的改动。
- Worker 协议改动至少运行本地冒烟脚本；全仓库代码改动遵循 `AGENTS.md` 的测试、类型检查和 lint 要求。
- 部署、远端 D1 迁移、真实短信发送或任何真实用户数据上传都不是普通本地测试；必须先完成对应风险核对与用户授权。

## 8. 关联资料

- 产品规则、同步冲突与账户槽位：[`CLOUD-SYNC-DESIGN.md`](CLOUD-SYNC-DESIGN.md)
- 本地 Worker 接口和命令：[`worker/cloud-sync/README.md`](../worker/cloud-sync/README.md)
- PWA 与 Web Push 约定：[`PWA-IOS.md`](PWA-IOS.md)
- [Backblaze B2 定价与免费额度](https://www.backblaze.com/cloud-storage/pricing)
- [Backblaze B2 每日费用上限](https://www.backblaze.com/docs/en/cloud-storage-create-and-manage-caps-and-alerts)
- [Backblaze B2 S3 兼容 API](https://www.backblaze.com/docs/cloud-storage-s3-compatible-api)
- [B2 对象版本机制](https://www.backblaze.com/docs/cloud-storage-s3-compatible-api-bucket-versions)
- [B2 Complete Multipart Upload 返回版本 ID](https://www.backblaze.com/apidocs/s3-complete-multipart-upload)
- [B2 按版本永久删除对象](https://www.backblaze.com/apidocs/s3-delete-object)
- [B2 生命周期规则](https://www.backblaze.com/docs/cloud-storage-lifecycle-rules)
- [Backblaze B2 multipart 生命周期清理](https://www.backblaze.com/apidocs/s3-put-lifecycle-configuration)
- [Workers 资源限制](https://developers.cloudflare.com/workers/platform/limits/)
- [D1 定价与限制](https://developers.cloudflare.com/d1/platform/pricing/)
- [Cloudflare Workers 与 R2 本地模拟器](https://developers.cloudflare.com/r2/api/workers/workers-multipart-usage/)
- [Cloudflare 计费 FAQ](https://developers.cloudflare.com/billing/understand/faq/)
