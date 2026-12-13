# 星芒记录者 —— 项目交接与决策记录

> 这份文档的用途：把"只存在于对话里"的判断落成文字。
> 换机器、换会话、换工具之后，读这一份就能接手。
> 最近更新：2026-12-13
>
> **项目路径：`D:\File\idea\trae\starburst_recorder`**（2026-10-20 从 `D:\File\claude\` + 零宽字符 + `starburst_recorder` 搬过来，原因见 §9）

---

## 1. 这是什么

个人生活记录工具。**核心亮点是内置 AI**：随手记 → AI 自动整理分析出报告。
**本地优先**：无账号、无云端、数据全在自己机器上。

## 2. 技术底座（已定，勿轻易推翻）

| 项 | 选型 | 为什么这么选 |
|---|---|---|
| 框架 | React 19 + Vite 8 | 快速开发，热更新体验好 |
| 语言 | TypeScript **6.x** | **刻意锁在 6.x**，升到 7 会和 typescript-eslint 不兼容 |
| 路由 | react-router 8，**hash 路由** | 打包进桌面/手机壳后，hash 路由不需要服务端支持 |
| 样式 | Tailwind v4（**CSS-first**） | 用 `@theme` 定义令牌，**没有也不该有 tailwind.config.js** |
| 存储 | 桌面 **SQLite（`node:sqlite`）**；浏览器 / 安卓 Dexie 4 + IndexedDB | 桌面数据能自己复制一个文件备份；开发与手机仍是零原生依赖（详见 §4） |
| 桌面 | **Electron** | 本机不需要装 Rust/MSVC 就能出成品；以后想换 Tauri 也很便宜（包的是同一份 `dist/`） |
| 手机 | **Capacitor**（尚未开始） | 同一份 web 代码套壳 |
| 字体子集化 | Python fonttools | 一次性工具，产物已在仓库里 |

### AI 请求走哪条路（别改）

浏览器直连第三方 API 会被跨域策略拦掉（厂商配不配 CORS 头是碰运气的），所以：

- **桌面程序**：网页 → `window.desktop.chat` / `window.desktop.models`（`src/core/desktop.ts` 是唯一的能力契约）→ Electron 主进程 `net.fetch`。没有 CORS，key 也不进渲染进程的网络栈。用 `net.fetch` 而不是全局 fetch，是为了跟着**系统代理**走。
- **浏览器开发调试**：走 `vite.config.ts` 里的 `/__ai` 转发中间件，**目标地址放在请求头 `X-AI-Target`**，所以在设置页随便改服务地址都不用重启 dev server。对话是 `POST /__ai`，模型列表是 `GET /__ai/models`（长路径先注册，否则会被前缀吃掉）。这层只在开发时存在，打包产物里没有。
- **出口只有一个函数**：`src/features/ai/aiClient.ts` 的 `chat()` / `listModels()`。以后接手机端只在它里面加一支，别在页面里散着发请求。
- 两条路都回同一个「信封」`ChatTransportResult`，所以解析响应、把 401/404/429 翻译成人话的逻辑只写一份。
- **图片按 OpenAI 的 content parts 发**：`content` 允许写成 `[{type:'text'}, {type:'image_url', image_url:{url}}]`，url 是压缩后的 JPEG dataURL。图片是**一次性的输入，不落库、不进备份**。

### 应用内更新与下载源（2026-10-26，2026-11-01 增补双通道）

- **检查更新**：以 GitHub API 的 Release 为主，拿不到再问 Gitee；更新说明优先从 GitHub Pages 拉 `notes.zh.md`（`updateService.ts` 与 `electron/main.cjs` 各有一处地址，改的时候两边一起改），拿不到再用 Gitee Release 正文（版本对得上才用），最后退回 GitHub 的英文说明。
- **下载顺序（2026-10-29 改为用户可选）**（`src/features/update/updateService.ts` 的 `downloadUrlsFor` / `orderUrlsBySource`；UI 在「版本」页「下载源」卡片，存 `localStorage` 的 `sb_update_source`）：**下载源由用户自己选（Gitee / GitHub），默认 Gitee**；选中的先试、失败换另一个兜底，全失败才报错；错误信息按源合并，不要只报最后一个。桌面端 `electron/main.cjs` 的 `normalizeRelease` 返回的顺序不跟用户偏好走，渲染层 `downloadUpdate` 按当前设置再排一次（改偏好不用动主进程）。
- **正式版 / 测试版双通道（2026-11-01）**：`sb_update_channel` 存用户选择（默认 `stable`），「版本」页可切换，切换后立刻按新通道检查。正式版走 GitHub `/releases/latest` + Gitee 兜底，永远过滤预发布；测试版走 GitHub `/releases?per_page=20`，跳过 draft、按 SemVer 取最高，正式版也会参与排序（测试版用户能在正式版发布后升过去）。**测试版只放 GitHub，下载不拼 Gitee 地址**；官网与 `notes.zh.md` 只跟正式版，测试版说明直接用 Release 正文。版本比较统一按 SemVer（`src/core/utils/versionCompare.ts`，主进程里有一份同步实现）：`0.8.0-beta.2 < 0.8.0-beta.10 < 0.8.0`。更新弹窗对测试版显示角标和「可能不稳定」提示，并隐藏下载源选择。Android `versionCode` 同时换成 `base × 1000 + 通道`（正式版 999、beta.N 为 N），保证 beta 递增且低于同号正式版。
- **过渡提醒**：应用内更新逻辑跟着**已安装的版本**走。`0.2.7` 及更早只取一个下载源（GitHub 能查到就用 GitHub），国内手机上会卡住——这些用户必须**手动安装一次** `0.2.8`，之后才有双源回退。以后改下载源或检查接口同理：先发一版让用户手动过渡，不能假设老客户端会自己适应。同理，0.8.0 之前安装的版本不认识「测试版通道」，要体验测试版得手动装一次。

### 明确不做的事

- 不用 Python/pywebview 封装窗口（绕开既定路线、维护成本全在自己身上）
- 桌面存储已换 SQLite（2026-10-21）；**Android 暂不换**，等桌面这版跑稳再说（见 §10）

> 状态修正：早期“不发布 Web 端”的决定已由 2026-11-04 的生产 PWA 部署取代。当前站点、部署和验收记录见 `docs/PWA-IOS.md` §10。

### 官方频道：公告 / 邮箱订阅 / 反馈（跨平台）

这是 Web / PWA、Windows 和 Android 共用的通用功能，与 iOS 推送专项分开。当前实现、管理命令、
邮件发送方案、服务商适配边界和实施顺序统一记录在 [`docs/OFFICIAL-CHANNEL.md`](OFFICIAL-CHANNEL.md)。

## 3. 打包（Windows 与手机 debug APK 都能出）

> 本节是历史记录与设计背景。**当前发版的实际操作口径**（签名密钥、验签、版本派生、发版清单、已知坑）统一见
> [`docs/PACKAGING-AND-RELEASE.md`](PACKAGING-AND-RELEASE.md)，两者冲突时以那份为准。

### 命令

```bash
npm run dev              # 浏览器开发调试（最快的迭代方式）
npm run desktop          # 构建 + 打开桌面窗口
npm run desktop:installer # 完整安装包流水线
```

### Android（Capacitor，出 debug APK）

```bash
npm run build && npx cap sync android    # 前端产物同步进 android 工程
```

然后在 `android/` 目录下（**系统默认 java 是 1.8，必须显式指定 21**）：

```powershell
$env:JAVA_HOME='C:\Program Files\Java\jdk-21'
.\gradlew.bat assembleDebug --no-daemon
```

产物 `android/app/build/outputs/apk/debug/app-debug.apk`（约 10.7 MB），装机：

```powershell
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

- `minSdk = 29`（Android 10），`targetSdk = 36`，见 `android/variables.gradle`
- `android/local.properties` 里写 `sdk.dir=D:\Android\Sdk`
- gradle wrapper 已锁 **8.14.4-bin**（本机已缓存，构建时不下载）
- 页面跑在 `https://localhost`（Capacitor 默认 `androidScheme`），IndexedDB 按常规工作

### Windows 安装包流程

```
package/
├─ icons/make-icons.ps1           一套画法出全端（Windows .ico + Android mipmap），透明底
└─ windows/
   ├─ starburst-recorder.iss      Inno 脚本（安装界面细节）
   ├─ build.ps1                   流水线：构建 → 免安装目录 → 安装程序
   ├─ icon.ico / icon.png         应用图标（透明底）
   ├─ languages/ChineseSimplified.isl 简体中文语言包（官方包不带，随仓库走）
   └─ dist/                       安装包输出（不进仓库）
```

产物：`.local/artifacts/starburst-recorder-<版本>-setup.exe`（约 112 MB）。
`.local/release/`（免安装目录）和 `.local/artifacts/`（安装包）都已进 `.gitignore`。

**版本号、应用名、exe 名统一从 `package.json` 读**，由 `build.ps1` 用 `/D` 传给 Inno，避免两处各写一份。

#### 安装包规范（硬性，2026-10-23 定）

1. **Windows 安装包只出 Inno Setup 那一种。** 唯一入口是 `npm run desktop:installer`。
2. **禁止用 electron-builder 的 `nsis` target 出安装包。** `build.win.target` 和 `build.nsis` 已经从
   `package.json` 里删掉，就是为了让 `npx electron-builder` 再也产不出第二个安装器。别加回来。
3. **`desktop:pack` 只产免安装目录**（`electron-builder --win --dir` → `.local/release/win-unpacked`），
   它是 Inno 的输入，不是交付物。
4. **交付物只有两个**：`.local/artifacts/*-setup.exe`（安装版）、`.local/release/win-unpacked/`（免安装版，
   必须整个目录一起拷，Electron 依赖同级 `resources/`、`locales/`、dll，单拎 exe 启动不了）。
5. **打包完顺手清产物**：`.local/release/` 下应该只有 `win-unpacked/`（外加 electron-builder 自己写的
   `builder-debug.yml`，无害）。如果冒出 `星芒记录者 Setup x.y.z.exe` 或 `*.exe.blockmap`，
   说明有人又跑了裸的 `npx electron-builder`，删掉并查一下。
6. **主进程要读的静态文件必须在 `build.files` 白名单里**。`files` 是白名单不是黑名单，
   不在列表里的东西打包后直接消失（托盘图标 `package/windows/icon.ico` 就靠显式加进去才活下来）。


### 应用图标（2026-10-20 定稿）

设计：**星尘轨道 + 黑洞镂空 + 中心星芒**，青色 `#6ee7ff`，**不带方底**——方案 A：Windows 与 Android 都直接给带 alpha 的透明图。

```powershell
powershell -File package/icons/make-icons.ps1                                   # 出全端图标
powershell -File package/icons/make-icons.ps1 -PreviewDir .local/icon-preview     # 另出验收对照图
```

- 产出：`package/windows/icon.ico`（16/32/48/64/128/256）+ `icon.png`（512 预览）+ Android `mipmap-{m,h,xh,xxh,xxxh}dpi/ic_launcher.png` 与 `ic_launcher_round.png`（48/72/96/144/192）。实测**透明像素 85–87%、四角 alpha 全为 0**
- **每档单独渲染，不靠缩放**，且按尺寸降级细节：16/32 只画「环 + 核点」（细节在小尺寸必糊，实测过）；40–95 画环 + 星芒 + 轨道线；96 以上才加三颗星尘点与洞的暗填充（`-HoleAlpha 0` 即完全镂空）
- **Android 刻意不上自适应图标**：自适应图标的**背景层必须不透明**，现代启动器就会显示深色底而非透明剪影；想要"透明 + 不规则"只能走 legacy PNG（参考项目《氢风》，其 APK 的 `res/*.png` 透明像素 52–55%、四角 alpha 全 0）。所以 `mipmap-anydpi-v26/`、`ic_launcher_foreground`、`ic_launcher_background` **已删除——别加回来**。代价：部分国产启动器会给 legacy 图标自动加一层底，且放弃 Android 13 单色主题图标

### 桌面壳的关键决定

- **用自定义 `app://starburst` 协议加载页面，不用 `file://`**。原因：`file://` 的 origin 是 opaque，ES module / fetch / IndexedDB 都可能被拦；给一个标准 origin 之后这些都按常规工作。
- `electronDist` 指向 `node_modules/electron/dist`：**绕开 electron-builder"解压再重命名"那一步**，那一步在本机稳定报 `EPERM`（杀毒在扫描时锁住 `.tmp` 目录）。
- `contextIsolation: true` + `nodeIntegration: false`，preload 只暴露"窗口尺寸"一个能力。
- 窗口默认 1000×760，可自由缩放，最小 420×560，暂用系统原生标题栏。

### 自检（重要的验证手段）

```powershell
$env:STARBURST_SELFCHECK='1'; & "release\win-unpacked\星芒记录者.exe"
# 结果同时写到 %TEMP%\starburst-selfcheck.json
```

会探测：`origin`、手写体是否加载、IndexedDB 能否读写、页面是否渲染、**SQLite 通道能否调通（`sqlite: "ok:日记数/随记数"`）**。
**打包后必须跑一次**——asar 打包最容易出现"开发能跑、打包后白屏"。

## 4. 数据模型与"数据到底在哪"

**唯一真相源：`src/core/db/schema.ts`**（三张表 + 字段 + 索引见 `src/core/db/db.ts`）。

**存储抽象（2026-10-21）**：页面只 import `features/diary/diaryRepo.ts`，它由 `core/db/index.ts` 选中的 `DiaryStore` 实现提供；契约在 `core/db/store.ts`。**选择点按环境自动选**：桌面程序有 `window.desktop.db` → `sqliteStore`（主进程 `electron/database.cjs`，真库是 SQLite）；浏览器 / 安卓 → `dexieStore`。两种实现外面统一套 `withChangeBus`（`core/db/changes.ts`）：写方法成功后广播一次，`core/db/live.ts` 里**自实现的 `useLiveQuery`** 据此重查——不再依赖 dexie-react-hooks（它看不见主进程写的库）。契约要求：批量写返回受影响行数、导入三张表必须同一事务、任何实现都要能让页面收到变化通知。

**桌面 SQLite（2026-10-21 落地）**：用 Electron 44 内置的 `node:sqlite`（Node 24 自带），**不装原生模块、不用为 Electron 重编**；主进程 `electron/database.cjs` 建表 + WAL + 预编译语句，渲染进程只能通过 `db:call` 白名单调方法，拼不了任意 SQL。数据库文件：`%APPDATA%\starburst-recorder\starburst.db`。旧 IndexedDB 数据**不自动迁移**：设置页「数据与备份」里有「旧版数据」卡片（桌面端、检测到老库非空时才出现），用户点确认后把 IndexedDB 里的日记 / 随记 / 天气并进 SQLite，搬完写个 `sb_legacy_migrated` 标记不再提示。

| 表 | 一行是什么 | 主键 / 索引要点 |
|---|---|---|
| `diaryEntries` | 一条普通日记 | `id` 主键；另有 `code`（7 位短编号，用来拼 URL）、`dateKey`、`createdAt`、`deletedAt`、`images`（内联图，JSON 文本） |
| `diaryDays` | 某天的信息（**一天一行**） | `dateKey` 主键；存天气 |
| `diaryStamps` | 随记的一笔 | `id` 主键；`dateKey` + `time`（'HH:MM'）+ `content` + `images`（内联图，JSON 文本）+ `deletedAt` |
| `schedules` | 一次性日程或重复任务 | `dateKey` 是开始日；重复任务的 `endDate` 是含当天的截止日；周 / 月 / 年多选规则分别在 `weeklyDays` / `monthlyDays` / `yearlyDates`；完成日期在 `doneDays`，逐日打卡文字、可选照片与 Unix 毫秒时间戳在 `checkIns`；旧数据缺字段时读为空数组，缺少真实时间时保留为 `null` |

日程是否在某天发生统一由 `features/schedule/scheduleMath.ts` 的 `occursOn` 判断：首页、日历、日程页和回顾共用这条规则。重复方式支持每天、每周多选星期、每月多选 1–31 号（短月没有该日期就跳过）、每年多选 `MM-DD`（允许 02-29，非闰年跳过）；规则从 `dateKey` 开始，到含当天的 `endDate` 截止。安卓 `ScheduleReminderPlugin` 对一次性和重复任务都每次只排下一次匹配的闹钟，通知后再找下一次，并在设备重启或时区变更后恢复。桌面与打开中的网页每分钟检查一次；通知权限在用户勾选提醒时申请，实际投递成功后才写入当天去重记录。关闭中的 PWA 另由设置页 Web Push 处理，服务端只存时间、重复规则和类别，不存标题。

每日打卡除了 `doneDays` 完成状态，还可在 `checkIns` 按日期保存文字、一张内联压缩照片和完成时的 Unix 毫秒时间戳；编辑记录不改时间，撤销完成会保留文字与照片并清空时间。历史记录按日期倒序展示；没有历史打卡时间的旧数据明确显示未记录，不用当前时间补造。首页和历史日程页的任务卡片共用打卡窗；明信片按原图比例完整排布，按照片高度扩展画布，不额外存一份摘要，图片随日程分区备份。

### 四个关键设计决定

1. **随记的"每天一份"是视图，不是存储。** 存储上是一笔一行，界面按 `dateKey` 聚成一天一份。这样"按时间排序、单独改某一笔的时间、以后 AI 按时间线解析"都是白拿。
2. **删除一律软删除**：只把 `deletedAt` 写成时间戳，查询永远带 `deletedAt === null` 过滤。"撤销"和"回收站恢复"就是把 `deletedAt` 改回 `null`。
3. **天气按天存**，不挂在日记或随记上：同一天的多条日记、多笔随记**共享同一份天气**（所以随记页改了天气，日记页眉立刻跟着变）。
4. **天气链存成字符串 `'晴→雨→阴'`**，不存数组：老数据（单个 `"晴"`）用同一个解析函数照样读得出，**不需要数据迁移**。显示时再转成"晴转雨阴"和图标链（见 `src/features/diary/weather.ts`）。

### 数据实际存在哪（重要）

**不在项目文件夹里。** 三个容器各有各的存储，**互不相通**：

| 环境 | origin | 数据位置 |
|---|---|---|
| 浏览器开发 | `http://localhost:5173` | 浏览器自己的 profile（IndexedDB） |
| 桌面程序 | `app://starburst` | `%APPDATA%\starburst-recorder\starburst.db`（SQLite 文件，同目录还有 Chromium profile） |
| 手机 App（将来） | `https://localhost` | App 私有目录（IndexedDB） |

> 桌面端这个目录名来自 Electron 的 `app.getPath('userData')`，取的是 **package.json 的 `name`**（`starburst-recorder`），
> 跟 `build.productName`（星芒记录者）没关系——那个只决定打包出来的 exe 叫什么。
> 设置页「数据与备份 → 数据在哪」里同时显示这个目录和 `starburst.db` 的完整路径（由主进程报上来），所以界面上写的是真话。

所以：**浏览器里攒的日记，打出来的桌面程序里一条也看不到**，搬家只能靠「导出 → 导入」。
导出与导入都已做（都在设置页的「数据与备份」页里），数据闭环现在是通的。

### 备份分区加密与 AI 模型分享（2026-11-03 加，2026-11-18 扩展）

备份默认是**明文 JSON**，而 `sb_ai_models` 里存着用户的 API Key。一份备份文件躺在网盘、
聊天记录、邮箱附件里，等于密钥跟着一起走——别人拿到就能直接花用户的额度。
AI 模型配置（模型列表、启用项、推理设置）在备份选择框里单独作为「AI 模型」分区，
不混在普通偏好设置里。新格式写到 `sections.aiModels`；读取旧备份时，会把 `sections.prefs`
里的模型键自动拆到这个分区，旧备份仍可恢复。

AI 模型是独立备份分区。导出时可分别选择「加密模型 API Key」和「加密其他已选用户数据」；
两类内容分别封装，使用同一口令。所有分区都可以选择明文导出，避免用户忘记口令后失去唯一备份。
非 AI 分区的密文放在顶层 `encryptedSections`，分区名保留用于导入选择，分区内容不暴露。
导入先让用户选分区；只在选中的分区需要解锁时询问口令：

- **只加密 `apiKey` 这一个字段**，其余（模型名、baseUrl、温度…）保持明文。
  这样即使口令忘了，导入端也能把「哪些模型、叫什么名字」原样恢复，只丢密钥——
  比整份文件打不开好得多。
- 其他用户数据按选中分区加密；导入时跳过或输错口令，只跳过无法解锁的分区，
  未加密分区仍照常导入。加密的 AI Key 解不开时只清空密钥，模型配置仍可导入。
- 格式 `enc:v1:<salt>:<iv>:<密文+tag>`，三段 base64url。`PBKDF2-SHA256` 15 万次派生
  （盐 16 字节随机）、`AES-GCM`（IV 12 字节随机）。口令错时 GCM 校验失败会**抛错**，
  不会解出一串乱码，所以「口令错了」和「文件坏了」能区分开。
- 导出时口令留空，或明确选择「不加密，直接导出」，都是明文备份。
- AI 模型设置页可分享单条模型配置为二维码、分享码或文件；本机 id 与连接测试记录不分享。
  API Key 默认加密，也可以选择明文分享并看到风险提示。接收端先预览，正确解锁后才把配置作为新模型加入。
- 实现在 `src/features/settings/secretBox.ts`、`src/features/diary/diaryBackup.ts`、
  `src/features/settings/DataPage.tsx`、`src/features/ai/AiModelShareDialog.tsx` 与
  `src/features/share/shareCode.ts` / `shareAdapters.ts`。
  弹框是 `SecretDialog.tsx`，两种模式共用一个组件。

### 成就明信片（2026-11-19）

- 日程历史按日期从已完成任务即时生成明信片；打卡说明与照片来自对应日程的 `checkIns`，不另存重复摘要。
- 日记、随记、食物、套餐、摄入与收支沿用原有分享码 / 导入协议；保存的 PNG 使用各自主题，记录带照片时优先显示照片封面，并在分享弹窗内预览。
- 2026-11-22：记录卡片右下角二维码指向官网下载安装区；弹窗原有二维码仍用于导入记录。
- 训练页把当日记录与全部动作历史分开。动作历史按已保存的名称分组，同一天的训练通过记录身份打开。动作管理维护录入快捷项；历史改名按明确选择的场次和动作预览，逐场检查记录版本，只修改名称与已失效的旧标签关联。
- 训练详情与月度回顾使用 `AchievementPostcardDialog`，从已有汇总数据本机绘制 PNG，不写入数据库。训练卡只带类型、时长、组数、动作与训练感受，不带训练备注；月度回顾的睡眠与收支字段默认隐藏，用户勾选后才进入图片。
- 首页品牌区可点星芒收起；状态存在 `sb_home_brand_hidden`，作为普通外观偏好进入 `userPrefs.PREF_GROUPS`，备份与导入会带上它。收起后只影响首页的品牌展示，不影响功能入口和任何记录。

**这条只保护「备份文件在别人手里」这一种情况**，保护不了本机：应用自己要用密钥，
存在 `localStorage` / SQLite 里的仍是明文。要防本机得让用户每次启动输口令，
那是另一个量级的取舍，没做。

### 图片：随记配图与日记图文混排（2026-10-30 加）

参考 Memos（资源 + 正文内联引用）、Day One（纯照片条目）、Joplin / Obsidian（附件 + 内联标记）的做法，定下三条：

- **图片直接存在记录里**（`DiaryImage { id, dataUrl, width, height }`，一条最多 9 张），**不另开图片表**：软删除、回收站、备份、跨设备导入天然一致，代价是备份文件变大。Dexie `version(10)` 给老记录补 `images: []`；SQLite 建表带 `images TEXT`，老库用 `ALTER TABLE` 补列（`PRAGMA table_info` 判断）。
- **日记正文仍是纯文本**，图片用标记 `[[img:ULID]]` 占位（`features/diary/imageTokens.ts`，纯函数 + 单测）。锁定态渲染成真图；编辑态文本框里看到标记，另有缩略图一排可删。正文里没被标记引用的图（例如 AI 润色把标记弄丢）在末尾以「附图」显示，不会悄悄消失。
- **压缩 / 原图两种存法，分模块可覆盖**：默认全体压缩（日记长边 1600 + JPEG 0.82；健康食物图 / 经济票据图长边 512、1:1），设置页「数据与备份 → 图片怎么存」先选全体，再给日记、健康、经济各自选「跟随全体 / 压缩 / 原图」。键为 `sb_image_quality` 加上 `sb_image_quality_{diary,health,finance}`（`shared/media/imageQuality.ts` 统一读写，日记转码仍在 `features/diary/imageAssets.ts`）。导出 Markdown / 纯文本与 AI 润色一律先 `stripImageTokens`；记录级 JSON 导出保留图。随记可以只有图、没有字。

### 数据规模：单文件够不够（2026-11-02 分析）

结论先说：**单文件 SQLite 不是瓶颈；整库读取仍占内存，旧版单文件 JSON 备份的峰值问题已由 2026-12-05 的默认 ZIP 流式导出缓解。** 后续重点是查询裁剪与图片外置评估。

2026-12-05 已发布 v0.24.1（默认 ZIP 备份）和 v0.25.0（逐条融合导入、备份操作反馈、Windows 托盘入口）；当时以 Cloudflare Workers、D1 和 R2 启动原型。此为历史记录，当前存储选型、进度与验收顺序见[云服务总文档](CLOUD-SYNC.md)。

**现在长什么样**

| 环境 | 存储 | 形态 |
|---|---|---|
| 桌面 | `%APPDATA%\starburst-recorder\starburst.db` | 一个 SQLite 文件（WAL 模式），图片是 `images TEXT` 里的 base64 |
| 浏览器 / 安卓 | IndexedDB（Dexie） | 同一个 origin 一个库，同样内联 base64 |
| 备份 | 默认 `.zip`（2026-12-05 起） | `backup.json` 分块压缩；图片单独放 `media/`，清单保存文件大小与 CRC32；仍可导入旧 `.json` |

**膨胀从哪来（图片是唯一的量级项）**

一张 1600 长边、JPEG 0.82 的手机照片约 **300–500 KB**，存成 dataURL 再 ×1.37 → **400–700 KB/张**；一条记录最多 9 张（`normalize.ts` 的 `MAX_IMAGES`）。按「每天一条带 2 图」的常见用法估：

| 周期 | 纯文字用户 | 图文用户（2 图/天） |
|---|---|---|
| 一天 | ~2 KB | ~1 MB |
| 一月 | ~60 KB | **25–40 MB** |
| 一年 | ~0.7 MB | **300–480 MB** |
| 五年 | ~3.5 MB | **1.5–2.4 GB** |

纯文字记录（日记、随记、收支、睡眠、训练）一年也就几 MB，**可以忽略**；量级完全由照片决定。开「原图」存法会把上面的数字再放大 3–8 倍。

**三个真正的瓶颈（按撞墙先后）**

1. **备份曾一次性读进内存（旧 JSON 路径）。** 旧路径会依次保留整库对象、完整 JSON 字符串、UTF-8 / Base64 副本，安卓容易在 100 MB 左右的图文库上耗尽 WebView 内存。2026-12-05 起默认 ZIP：`backup.json` 逐块序列化并压缩，图片单独写入 ZIP；安卓通过 SAF 分块落盘，不再构造整份 JSON 或整份压缩包。`exportAllData()` 目前仍会先把用户数据读入 JS 对象，因此超大库仍有这部分基础内存成本；整区加密导出也保留旧加密流程，仍需构造完整 JSON。
2. **列表查询带图。** 「全部记录」页用 `everyEntry()` / `everyStamp()`（`SELECT *`）拿整库再在前端排序分页——为了显示 20 行，把几万张图的 base64 全搬进渲染进程；桌面上还要跨一次 IPC 序列化。**这是近期最该修的一条**：库到 50 MB 时页面会明显变卡，与备份无关。
3. **软删除 + 回收站会长期留存。** 删掉的东西 `deletedAt` 一写就一直在库里，也一直在备份里。这是刻意的（回收站要能恢复），但「彻底清空回收站」应当是常规操作，否则库体积只增不减。

**单文件本身撑得住吗**：SQLite 的理论上限是 281 TB，GB 级单文件对它是日常；IndexedDB 的配额通常是可用磁盘的 50–60%。所以「一个文件」不是问题，**「每次都把整个文件搬进内存」才是**。

**分阶段方案（触发条件写死，别提前做）**

| 档 | 做什么 | 什么时候做 |
|---|---|---|
| 0 | 列表查询不取图片：新增 `briefEntries()` / `briefStamps()`，只取 `id/code/dateKey/time/content/createdAt/updatedAt/deletedAt` 加图片**张数**；「全部记录」页、日历、全局搜索、AI 上下文改用它 | 下次发版就做（与库体积无关，属于正确性） |
| 1 | 备份分卷：按年份切 `…-2026.zip`，单卷目标 ≤ 20 MB，导入端识别多卷并按顺序合并 | 库 > 80 MB 或图片 > 1500 张 |
| 2 | 图片外置：附件表 + 文件系统（桌面 `userData/attachments/`、安卓私有目录），DB 只存 `id/宽/高`；ZIP 备份已于 2026-12-05 提前完成，附件寻址仍待评估 | 库 > 150 MB |

2 档之后「单文件」才真正和「图片体积」解耦，但代价很大：软删除、回收站、跨设备导入导出全都要重写一遍图片寻址，**在 1 档还能撑住之前不要动**。

**如果只记一句话**：换存储引擎解决不了这个问题，把「整库读进内存」拆成「按需取」才是。

### 睡眠（2026-10-29 加，2026-11-01 补白日小憩）

范本调研过 SleepDiaries（MIT，临床共识睡眠日记）、Gadgetbridge、Health Connect 的睡眠模型，取舍如下：

- **一夜一行，`dateKey = 起床那天`**（用户拍板：周五晚睡周六起 → 记周六）。「昨晚睡了几小时」跟日常语感一致；表 `healthSleeps`（Dexie version(9) / SQLite 同名表），跟健康表同构（ULID id、7 位 code、软删除）。
- **时长口径分开**：`sleepMinutes(bedtime, wakeTime)` 是在床跨度；真正睡眠时长走 `nightSleepMinutes`：深睡、浅睡、REM 三项都完整时严格按三项求和，否则从在床跨度扣除逐条夜醒分钟或旧 `wakeMinutes`。小憩单独汇总（`sleepNapStats`），**不混进夜间时长**。`wakeEvents`（`[{ time, minutes }]`）用于计次、扣时和定位夜醒，旧记录只有 `wakeCount` / `wakeMinutes` 时仍能扣除累计清醒时间。
- **分期时间轴**：可选 `stageEvents`（`[{ start, end, stage }]`，stage 为 awake / deep / light / rem）保留设备实际采样段，允许跨零点；设备导入与备份均保留。只有分期合计的旧记录显示比例和分钟合计，不将合计猜成先后顺序。AI 能从图表刻度识别区间时可预填估算段，标记 `estimated` 并允许在保存前校对；图表不清晰时只读取可确认的时长与夜醒汇总。
- **小憩的旧数据兼容**：Dexie version(14) 给老记录补 `naps: []`；SQLite 老库自动 `ALTER TABLE` 加 `naps` 列；备份导入 `pickSleep` 缺字段也补空数组。
- **入口是健康页「睡眠」卡片摘要 + `/health/sleeps` 一级页**（`HealthPage` 卡片、`SleepsPage` 明细 + `SleepDialog`），跟着 URL 里那一天走；删除软删 + 撤销，另有回收站页 `/health/sleeps/trash`（`SleepTrashPage`，逐条恢复 / 彻底删除 / 清空）；日历把「睡过觉」的日子和「记过摄入」一起标亮。健康档案没填也能记睡眠。
- **睡眠跟着整条数据链走**：备份导出/导入（`diaryBackup` 的 health 块加 `sleeps`）、导入冲突逐条抉择（`diaryMerge` 的 `sleep` 类目）、挑选记录导出（第 5 类）、AI 整理原料（历史摘要与当天都带「睡眠」行，没记就不提）。
- **睡眠 AI 截图识别**：`SleepDialog` 的图片入口提供文件选择与拍照；文件选择支持多选，最多三张压缩图一起送入 `sleepVision`。模型合并同一晚的互补字段、不累加重复指标；识别清醒总分钟与可读的时间段，图表估算会标明并可校对；图片只用于本次请求，不写入睡眠记录或备份。
- 行级校验 `pickSleep`：时刻必须是合法 HH:MM，坏的退回 '00:00'；评分只认 1–5，越界算没评；小憩只收合法且结束晚于开始的时段，一天最多 10 次。

### 摄入记录联动支出（2026-11-23）

- 「记一笔摄入」里的可选支出金额代表这次实际支出总额；保存到收支时直接使用填写金额并按分取整，不按食物或套餐份数相乘。份数只描述摄入量；留空、无效或非正金额不创建支出记录。

### 健康记录拆成一级页（2026-10-29）

首页的摄入 / 睡眠 / 体重三张卡不再铺记录，只留摘要、快捷记录和「查看记录」入口；明细、批量、回收站和各种设置都搬到各自的一级页：

- `/health/intakes`（`IntakesPage`）：日期导航 + 按钮行（记一笔 / 批量 / 回收站）+ 当天摄入列表。批量导出与删除、单条 JSON 导出、营养详情弹窗、删除撤销都在这。
- `/health/sleeps`（`SleepsPage`）：一天一条的详情卡 + 删除 / 回收站，理想作息设置从首页卡片搬到这里。
- `/health/weights`（`WeightsPage`）：按天看称重、可补记、可删单条（toast 撤销），称重日 / 提醒时刻设置搬到这里；趋势图和推算 TDEE 仍留在卡片上当概览。
- **健康分析入口（2026-11-21）**：健康首页把「健康分析」放到「身体测量」同级；`/health/insights` 汇总目标管理和近 30 天健康分析，旧 `/health/goals` 地址重定向到合并页。
- **食物库编辑可选同步历史**（`FoodLibraryPage`）：编辑时先选只改食物库，或同时更新引用该食物的历史摄入。同步走 `DiaryStore.saveHealthFoodAndSyncIntakes`，Dexie / SQLite 各自在事务里保存食物并更新快照；普通摄入按原克数重算名称和营养，套餐摄入只重算对应成分及合计。新增食物与摄入记录仍保留原有快照行为。
- **摄入食物库选择器**（`IntakeDialog`）：分「食物 / 套餐 / 常用」标签；常用列表由未删除的历史摄入派生，普通食物按 `foodId` 和套餐成分 `components[].foodId` 计次，套餐按 `mealId` 计次，次数多的优先、最近使用时间打平；不额外存收藏标记。
- **摄入份量显示与编辑**（`IntakesPage` / `IntakeEditDialog`）：关联食物库且设有标准份量克数的普通食物，列表按当前食物库标准显示摄入几份；套餐把当前库内配方各成分克数之和作为一份，记录卡按总克数显示份数，编辑份数时等比缩放各成分快照并按原营养比例重算。套餐标准跟随当前配方，不新增份量快照；手动记录、混合餐或找不到标准配方的套餐仍按克数或成分编辑。
- 三个页面共用 `shared/ui/DayNav`，和日记页同一套日期导航（前一天 / 后一天 / 回到今日 / 日历选择），日期写进 URL 的 `?date=`，刷新或返回都停在那一天；页面根节点挂 `useDaySwipe`，左滑下一天、右滑前一天（输入框与横向滚动控件内不触发）。

- 体重删除直接改档案里的 `weighIns` 并重算「最新体重」，没有新增表，也不进回收站。

### 长辈关怀模式（2026-10-29 加，me/older）

参考 aging-assist（MIT，Web 端适老化插件）、adaptive_ui_senior 与 WCAG 2.2 后定下的方案：

- **字号与首页分别适配**：全站 Tailwind 主要用 rem，在 `<html>` 上按档位设字号（`data-font-scale`，100/115/130/150%）；长辈关怀开启时首页突出日记、健康、经济、日历四个大入口，接收分享保留为次级入口。
- **点按区**在启用时用 `html[data-care-tap='on']` 抬到 48px 最小触控高度；关怀设置里的拨钮有独立 48px 方形点按区；**高对比**用 `html[data-care-contrast='on']` 提亮正文、加深分隔线。
- **字号档位独立于总开关生效**（长辈直接调字号也管用，总开关只管其余关怀项），状态存 `localStorage`，刷新即恢复。
- **减少动效**：`html[data-care-motion='on']` 关闭 CSS 动画、过渡和交互按压位移；按日期滑动也停用。
- **防误触**：`ConfirmDialog` 在「总开关 + 防误触」都开时，危险操作要点两次（按钮变成「再点一次确认」）才执行。
- 共享逻辑在 `src/shared/care/`（`careMode.ts` 纯函数 + `careContext.ts` / `CareModeProvider.tsx`，按 i18n 的 context/Provider 拆法，避免 Fast Refresh 警告，也避开 shared 反向依赖 app 的 lint 红线）；页面在 `src/features/me/OlderPage.tsx`。

### 推算 TDEE 与「问 ai 一下」（2026-10-29 加）

- **参考 TDEE**：Mifflin-St Jeor 公式按档案估出来的那个数，只管叫「参考」。公式对高龄、肌肉量流失、甲功/药物影响的误差常在 ±200 千卡以上，不能当真实消耗。
- **推算 TDEE**（`derivedTdeeEstimate` / `recentDominantDerivedTdeeEstimate`，`features/health/healthMath.ts` 纯函数 + 单测）：单个区间按能量收支法 `有摄入记录日的日均摄入 − 体重线性回归斜率 × 7700` 计算；摄入与称重分别取样，不要求同日配对。当前统一用最近 30 个完整日作主参考（90%），之前 90 日的有效估值只作轻参考（10%）；更早数据不参与。近期样本未达 7 个摄入日、4 次称重或 13 天跨度时不显示结果，历史样本不足则只用近期值，不用旧数据替代近期数据。称重回归继续做七日平滑、孤立突变过滤；今天排除在外，最终按 50 千卡取整。健康首页与体重趋势页共用此口径，趋势图仍可查看所选的历史范围。
- **称重**：档案行 `HealthProfile` 加 `weighDay`（1=周一…7=周日，null=不提醒）、`weighTime`（HH:MM，默认 07:00）、`weighIns`（`{dateKey, weightKg, createdAt}` 数组，最多 120 条，同一天只留最后一次）。**没有建新表**：这是单行档案的附属数据，建表会把并行改动面放大，也没必要。
- **称重卡**（`WeighInCard`）直接落库、不走档案表单草稿；记一次体重同时把档案里的 `weightKg` / `weightAt` 更新成最新值。
- **体重趋势图（2026-11-23 恢复到 2026-11-20 逻辑）**：折线和摘要直接使用称重记录原值，不平滑、不排除突变点；首页可选 3 / 5 / 7 / 30 天，详情页可选 7 / 30 / 90 天，区间包含当天。趋势页不展示全部历史横滑。
- **系统通知**：全局壳层 `WeighReminderHost` 在启动、称重设置变化和从系统设置返回时同步安卓本地通知；`/health/weights` 的用户操作负责申请通知权限并即时重排。Android 12+ 精确闹钟未授权时仍排不精确通知，并在称重设置页说明可能延迟。桌面/浏览器由全局宿主每分钟检查（`weighNotify.maybeNotifyWeighDay`），当天只提醒一次。Manifest 已声明 `POST_NOTIFICATIONS`；应用内横幅由称重卡自己显示。
- **摄入条三条线**：目标热量（细实线）/ 参考 TDEE（粗实线）/ 推算 TDEE（主题色细线，无数据不画），图例文案分别是「目标热量 / 参考TDEE / 推算TDEE」。
- **录入时的 AI 点评**（`IntakeAiReview`）：入口在「记一笔摄入」里，针对尚未保存的单份食物提供评价与自由追问；上下文含当前日记录、待录入食物、目标和档案。**只读不写库**。
- **摄入卡的 AI 点评与分享（2026-11-23）**：`HealthPage` 按 URL 中的 `date` 查询当天记录，AI 点评使用同一批 `intakes`、`sumMacros` 结果和 `dayTargets`，由用户显式点击后调用 `aiClient.chat()`；不带档案、体重或其他日期，不落库。无记录、未配置 AI、请求失败均显示可理解的状态，结果标明仅供一般饮食参考。当天汇总分享图由 `IntakeDaySummaryShareDialog` 和 `intakeSummaryImage.ts` 在本机生成，列出当天所有摄入条目并汇总热量与三大营养素；只走图片保存流程，不创建可导入的整日分享协议，不带档案或体重。
- **助手对话事实与写入边界（2026-11-22）**：`assistantTools.ts` 的食物（名称 / 标签）与套餐搜索返回总数、当前页与下一页状态；用户要完整清单或查漏时必须翻到最后一页。食物数值保留库内精度；套餐营养复用 `healthMath.mealTotals`，与健康页同一算法，缺失成分时不把部分合计冒充完整。`assistantAgent.ts` 要求优先引用库内数值、把估算与推断明说，并禁止将待确认卡片说成已写入。待确认的食物 / 套餐操作先加载完整详情；加载失败时显示重试并禁用确认。卡片预览展示当前值与目标值，可在确认前编辑草稿，只有用户确认后才写库。悬浮助手多选栏的「导出所选」是明确主按钮，导出弹窗仍由用户选择格式和附加内容。
- **助手回答版本（2026-12-11）**：完整助手里编辑已有用户问题，会在原会话、原轮次重新生成；每个版本一起保存对应的问题、回答和后续消息，使用 `m/n` 切换时还原完整路径。生成中断时从当前版本快照恢复。回答快照新增字段均为可选，旧版 localStorage 与备份无需迁移即可读取。删除消息时同步清理版本里隐藏的后续副本，避免切换版本后恢复已删内容。实现位于 `assistantChatStore.ts`；完整页面布局位于 `AssistantChat.tsx` / `AssistantPage.tsx`，悬浮助手仍使用紧凑布局。
- **助手长对话存储（2026-12-13）**：每段对话不设消息条数上限。会话快照存于独立 IndexedDB `starburst-assistant-chat`，启动时先读取并校验旧 localStorage / 单会话数据，成功写入 IndexedDB 后才删除旧副本；若新库已有数据，按会话 ID 与 `updatedAt` 合并旧版回退期间的本地变更。备份导入导出和云同步都必须先等待待写入队列完成，并从会话仓库读取完整快照；云同步 outbox 只在 localStorage 留小型变更标记，不再复制完整聊天 JSON。模型请求仍由 `assistantContext.ts` 按 token 窗口压缩，不把整段无限历史塞进单次请求。存储仍受浏览器/设备配额限制；写入失败须在助手界面显示告警。入口在 `src/main.tsx`，存储实现为 `assistantChatDb.ts` / `assistantChatStore.ts`。

### 从手机健康应用导入（2026-11-01 加，安卓实验功能）

- **只读、只导体重与睡眠**：走 `@krzysztofkostecki/capacitor-health` v8.4.0（Health Connect 封装），`features/health/deviceHealth.ts` 里 `canImportFromHealthApp()` 只有安卓原生壳返回 true，浏览器与桌面根本不显示入口（`HealthPage` 的「设备」卡片）。窗口固定近 30 天、单次最多 1000 条（`DEVICE_IMPORT_DAYS` / `READ_LIMIT`）。
- **入口在健康首页**（`HealthDeviceImportDialog`）：读数据 → 列出体重与睡眠 → 勾选 → 导入。体重按天去重写进档案 `weighIns`（保留 120 条，并回填 `weightKg` / `weightAt`）；睡眠按夜去重，当天已有 `sleepOfDay` 就跳过。**不覆盖手记内容**，只补空着的日子。
- **权限声明由插件自带**：`android/app/src/main/AndroidManifest.xml` 没有再手写 `android.permission.health.*`，插件清单已声明全部权限与 rationale 的 `PermissionsRationaleActivity` / `activity-alias`；应用这边只提供隐私政策：`public/privacypolicy.html`（Vite 复制到产物，`cap sync` 后落在 `assets/public/`），`strings.xml` 的 `health_connect_privacy_policy_url` 指向 `file:///android_asset/public/privacypolicy.html`。`minSdkVersion = 29` 满足 Health Connect 的 26+。
- **状态是实验功能**：代码与单测（`deviceHealthMap.test.ts`）只覆盖映射与去重逻辑，**尚未在真机上验证**授权弹窗与读取结果；官网、更新说明与更新日志都按「实验」写明。

---

## 5. 界面与设计约定（最容易丢的部分）

- **主题**：默认「深空」，可切「浅色」。导航背景、强调色、悬浮球颜色**全部由主题色 `--sb-accent` 用 `color-mix` 派生**。
- **纸**：米白偏黄 `#f7f2e8`、**直角**、靠柔和投影从桌面托起来。浅色模式下桌面加深、纸用纯白。
- **纸色与墨色刻意不跟主题色变**：换主题色时纸仍然是纸。主题色只当点缀（按钮、贴纸描边）。
- **手写体**：霞鹜文楷，子集化为 GB2312 全字库（约 1.5 MB，7068 字），放在 `src/assets/fonts/` **交给 Vite 处理**（放 `public/` 会在桌面壳里 404）。
- **横线不贯穿**：线只在版心内，左右留页边距。
- **段首两个方格**不是装饰：它同时就是"首行缩进两字"的载体，缩进和视觉是一体的。
- **随记时间轴**：轴线**贯穿整张纸**、节点用**空心环**、只记今天时插入「现在」标记（每分钟自动走）。
- **天气小贴纸**：斜贴、图标链 + 全文。
- **天气查询（2026-10-21）**：点天气贴纸 → 弹窗底部「查天气」，走 Open-Meteo（免费、无 key）。地点优先自动定位，定位被拒/超时就地展开「换地点」，按中文地名搜城市；地点存 `localStorage` 的 `sb_weather_place`。查到的结果**不自动落库**：弹窗里显示「查到：🌧️ 雨」，用户点「填上」才替换天气链，点「不用」什么都不动，最终仍要点「确认」才写库。一天只取一个主天气（预报接口回查 90 天内，更早走 archive 接口），不按小时拆变化链。Android 已声明定位权限，拒绝也能手搜城市。
- **按钮**：统一实心（主题色）+ 反色文字；**删除类一律用危险色红**，形状尺寸与主按钮一致。**「返回上一级」用实心危险色红 + 反色文字**（`buttonStyles.BACK_BUTTON`，2026-10-20 用户在预览页里对比四种形态后选定）：它和「删除」同色，所以两者同框时长得几乎一样（日记编辑页头部就是这样），这是知情的取舍，改口只动 `BACK_BUTTON` 一处。
- **页内栏目切换**：用 `shared/ui/Tab.tsx`，日记/随记/回收站三处共用。
- **删除保护**：任何删除都要二次确认，并在底部提示条给「撤销」。
- **批量多选**：日记列表、随记、回收站、AI 模型列表四处共用一套。顶部「批量」进入（进入后页面上的动作按钮收起）；选中态 = 描主题色 + 纸面/行染一点主题色 + 勾；操作在**底部悬浮工具条**（日记与随记：全选/反选/取消/删除/移动日期/导出/完成；回收站：全选/反选/取消/恢复/彻底删除/完成；AI 模型：全选/反选/取消/设为启用/删除/完成）。**状态与工具条已封装**：`shared/ui/useBatchSelect.ts` 管进入/退出/选中/全选/反选/清空，`shared/ui/BatchActions.tsx` 渲染固定的「全选/反选/取消 + 页面动作 + 完成」，页面只传 ids、量词和中间几个动作；底条外壳是 `shared/ui/BatchBar.tsx`，按钮样式在 `shared/ui/buttonStyles.ts`。
- **设置页是两级结构（2026-10-20 重整）**：入口在「我的」，按**主题域**分成两张菜单——`/me/settings`（应用级：语言 `/me/settings/language`、主题 `/me/settings/theme`、数据与备份 `/me/settings/data`、清理缓存）与 `/me/agent`（助手相关：悬浮球 `/me/agent/ball`、AI 模型 `/me/agent/ai`）。菜单行用 `shared/ui/SettingRow.tsx`（emoji + 名称 + 一行小字 + **右侧「当前值」药丸** + ›）；二级页外壳是 `shared/ui/PageShell.tsx`（原 `SettingSubPage`：菜单页也在用它，"Sub/次级"名不副实，2026-10-20 改名；顶部「← 设置 / 助手」**实心红返回按钮**（`BACK_BUTTON`）+ 页面名 + 当前值药丸 + 一句说明）。**页内返回不能省**：桌面壳没有系统返回键、安卓的实体返回键也还没接（ROADMAP 第 7 项）。二级页"一页只剩一块"时 `SettingCard` 不写 `title`（页面名已经在上面了，避免同一个名字出现两遍），卡片里第一组用 `<SettingGroup first>` 去掉那条多余的分隔线；窗口尺寸并进「主题」页的第二张卡（`WindowCard`），只在桌面程序里出现。「点一下就选中」的格子统一用 `buttonStyles.choiceTile()`。目的：菜单一眼读到当前值，二级进去只改一件事。旧的 `/settings*` 地址留了一条跳转到 `/me/settings`。主题色色块**必须留描边**，否则浅色模式下色块跟卡片背景糊在一起。主题色带中文名（青 / 薄荷 / 藕荷 / 曙红 / 麦黄 / 雾蓝，见 `app/theme.ts` 的 `ACCENT_COLORS`），名字写在色块下面——色值没法念，名字才说得清"我用的是哪个"。厂商、悬浮球形象这类「点一下就选中」的格子，宽屏 4 列、窄屏自动收回 2 列（`sm:` 断点 640px）。
- **清理缓存（2026-10-26 加）**：设置页一行「🧹 清理缓存」，点开先二次确认，说明里写明「日记、随记、健康、收支和 AI 配置都不会动」。**只清两类临时文件**：WebView / Chromium 的 HTTP 缓存，以及更新时下载到缓存目录 / 下载目录的安装包。三端实现各管一摊——安卓 `CachePlugin`（`WebView.clearCache(true)` + 递归删 `cacheDir` 与外部 `Downloads` 子项）、Electron `cache:clear`（`session.defaultSession.clearCache()` + 只删 Downloads 里匹配 `starburst-recorder-*-setup.exe` 的文件）、浏览器兜底走 Cache API 的 `caches.delete`。**绝不碰 IndexedDB / SQLite / localStorage / AI 配置**；单个文件删不掉就跳过（可能正被占用），不让整次清理失败。结果按实际字节数提示，「清完是空的」也要说清楚，别假装清了一堆。
- **AI 配置（我的 → 助手 → AI 模型，2026-10-21 改为模型列表）**：存的是**模型列表 + 同时启用其中一条**，每条都是完整配置（厂商、地址、模型名、key），所以可以整条切换、各用各的 key；存 `localStorage` 的 `sb_ai_models`（列表）与 `sb_ai_active`（启用 id），老版本的单套 `sb_ai_config` 第一次读时自动搬成第一条并启用、搬完删掉老键。**列表空串与「没存过」是两回事**：删掉启用中的那条会存空串，表示「明确没有启用」，不要自动退回第一条。新增表单嵌在「＋ 新增模型」按钮下方，编辑走弹窗，同一个 `features/ai/ModelForm.tsx` 两处复用。每条显示厂商、模型名、地址 + 打码 key、看图能力、上次测试结果（通了 / 没通 + 毫秒 + 时间，存在条目 `lastTest` 里，换地址或模型名就作废）。顶部「测试联通」**一键顺序测全部**并写回结果。批量管理复用日记那套。**删的是正在启用的那条时先挡一道**：弹窗说清「AI 助手会用不了」，给「去启用别的」和「仍然删除」两个出口，硬删后留空不自动顶替。**模型名拉不到时不是死路**：表单里直接给出该厂商的模型列表/控制台网址（`AI_PROVIDERS[].modelListUrl`），自定义厂商回退到 `{baseUrl}/models`，并说明可以手填；模型名下拉用自绘 `shared/ui/ComboBox.tsx`（不用 `datalist`，它会按当前值过滤成只剩一条，看起来像「只拉到一个」）。厂商和模型两个下拉都支持「点开挑 + 直接手填」。每个字段都配一句人话说明（地址填到哪一层、模型名去哪抄、key 怎么拿）；key 带显示/隐藏；**改动自动保存**，不设保存按钮；「测一下」给**分步诊断**（① 填写 → ② 连接 → ③ 密钥 → ④ 模型 → ⑤ 看图），卡在哪一步就说清「是什么问题、下一步怎么办」，不把 `401 invalid_api_key` 原文丢给用户。
- **AI 整理成日记**：入口在**随记栏的按钮区**，文案「✨ AI 整理」（这天一笔没记、或没启用任何模型时不亮）；原料 = 当天随记 + 当天天气；**口气从一排胶囊按钮改成下拉栏**，三档——自然口语 / 小学生腔 / **书面文笔**（2026-10-23 加：段落要衔接成一条线、不流水账、不虚构、有看点、用词稍讲究）；**草稿没被手改过就自动按新口气重写**，改过就只切不覆盖。提示词里写明**给模型留发挥空间**：风格只定调子，不规定句式模板，免得每篇长得一样。草稿在弹窗里可编辑，点「写入日记」才往当天**新建一条**日记，**随记原文一条不动**。提示词里的规矩：只写记录里真有的东西、不许编造、不要小标题/序号/Markdown/第二人称、**没给的信息（比如没记天气）一个字都别提**。模型列表里每条都可「停用」，停用后 `sb_ai_active` 存空串、AI 入口全灰，配置一条不删。
- **数据与备份（我的 → 设置 → 单独一页 `/me/settings/data`）**：导出全部（一份 ZIP，含日记 / 随记 / **天气** / 回收站里删掉的；`backup.json` 压缩、图片作为 `media/` 文件保存，带大小与 CRC32 校验），可导入 ZIP 与旧版 JSON。安卓通过 SAF 分块写文件，避免把整份 JSON 和压缩包同时留在 WebView 内存。备份文件带 `app` 标记和版本号，用来对用户说清「这不是星芒记录者导出的」。**导入语义 = 合并，冲突由用户逐条抉择**（2026-10-23 改，原来是「同 id 以备份为准」悄悄覆盖）：选完文件先跟当前库比对，**内容 / 日期 / 时刻 / 删除状态**任一不同才算冲突，完全一样的不算；有冲突先弹 `ConflictDialog` 逐条列「本地 vs 备份」并给「保留本地 / 用备份」，**默认全部保留本地**（导入是加分操作），顶部有「全部用本地 / 全部用备份」；用户选完再把剔除过的备份喂给 `importBackup`，三张表同一个事务。冲突判定与剔除是纯函数（`features/diary/diaryMerge.ts` 的 `findConflicts` / `pickIncoming`），底层 importBackup 一行没动，所以浏览器（Dexie）与桌面（SQLite）行为完全一致。**导入前自动存一份快照**（`星芒记录者-导入前快照-*.zip`），快照没存成就中止导入、数据不动。旧 JSON 仍能导入；加密分区仍走已有 JSON 加密路径。**校验刻意宽容**：坏条目单独剔掉并报数，而不是整份拒绝——不该因为一条脏数据让你丢掉整个备份；未知字段不落库。导入后给分项统计（新增 / 覆盖 / 跳过），而不是一句「导入成功」。`ConfirmDialog` 加了 `tone`：删除类红、导入这类主题色。**挑选记录导出（0.2.10）**：除了整库备份，四类记录（日记 / 随记 / 健康摄入 / 收支）可以逐条勾选混导，格式 Markdown / 纯文本 / JSON；纯函数在 `features/records/recordExport.ts`（勾选、日期筛选、三种格式渲染），弹窗 `RecordExportDialog` 两处共用——数据页（空勾选打开）与健康页批量条（把当前勾中的摄入带进去预选）。导出文件按日期正序、种类分节；JSON 只保留勾选的原始行（软删除的永远不带）。

- **壳层滚动模型（2026-10-20 重整）**：壳层固定一屏高（`h-dvh` + `overflow-hidden`），**只有内容区 `main.sb-scroll` 自己滚**——原来是整页滚，桌面端侧栏会被内容顶出视口。手机端 `nav` 用 `order-last` 自然落在屏幕底部（不再是 fixed 浮层，所以内容区不用留 pb 去躲它）。弹窗打开时用 `shared/ui/useScrollLock` 锁住内容区，消掉"滚动穿透"。**弹窗外壳统一走 `shared/ui/Modal.tsx`**（遮罩 + 居中面板 + 点遮罩/Esc 关闭 + 自带锁滚动），5 个弹窗共用：ConfirmDialog / WeatherDialog / ExportDialog / DatePickerDialog / AiComposeDialog。滚动位置归内容区管：**换板块复位到顶，同一板块内进出（日记列表 ↔ 某一篇）保留位置**。

- **导航（2026-10-20 重整）**：四格——**首页 / 记录（可展开） / 日历 / 我的**。「记录」这一组里装着日记、健康、经济：**桌面侧栏**缩进挂在「记录」下面一列，**手机底栏没法竖着嵌**，所以那里点「记录」是在**底栏上方**展开一行（三个子项横排）。展开状态是**派生**的——默认跟着路由走（人在记录/健康/经济下就开着），用户手动拨过一次就以手动为准（别用 effect 里 setState 去同步，会被 `react-hooks/set-state-in-effect` 拦住）。底栏在流里（见上一条），所以展开只是把内容区顶上去一点，不会盖住内容。

- **导航展开态不用箭头（2026-10-21 改）**：「记录」那一格原来带 `▾`、展开时转 180°，现在**去掉箭头**，只靠颜色说——开着 = 文字走主题色 + 一层淡主题色底（`bg-brand/15`），收起 = 常态灰。理由：子项就在旁边/上方明摆着，"有下级"不需要再画一个箭头；而展开与选中本来就是同一个状态，用同一种颜色同时表达两件事更省。同一格既是"当前板块"（`inRecords`）又是"展开着"（`recordsOpen`），两者只要有一个成立就用高亮色——省得同格出现两套高亮，互相打架。

- **日记编辑区（2026-10-22 重做）**：**未落盘之前一切都是内存草稿**——`/diary/new` 承载新增 / 图片导入 / AI 整理三路草稿，不写库。编辑页顶部有「保存」「迁移」：保存弹窗里「保存」写回编辑区指向的那篇（**从没存过的草稿不能点**），「另存为」选一天**新开一条**并把编辑区指过去；「迁移」把这篇日记整篇换到另一天（天气按天存，不跟着走）。左上角状态：有指向显示 7 位编号，**改动中红、与磁盘一致绿**；没有指向红字「未保存」。离开（返回/导航/安卓返回/关窗口）若有改动，弹「保存 / 另存为 / 放弃」三选一。**没有任何自动保存**。

- **图片导入支持多张（2026-10-22 改成交互式弹窗）**：点「图片导入」**先弹空窗口**，不直接拉系统文件选择器——多数人下意识只选一张，选完页面就换了；选图交给窗内「继续添加」，可以反复补，最多 9 张。缩略图可拖动、可点左右箭头、可删；**双击图片或点缩略图上的 🔍 打开全屏黑底灯箱**，滚轮 / 双指缩放、拖动平移、上一张 / 下一张（不改页序），Esc 只关灯箱、不关导入弹窗。点「开始识别」才逐张请求；结果留在窗内，**成功绿框 + 绿勾、失败红框 + 红叉**，此时排序直接改变内存里已识别 JSON 的合并顺序，按钮为「进入编辑 / 继续添加 / 开始识别 / 退出」。失败页在正文里留「［第 N 张没认出来］」占位，可原地重试；整批读出多个日期时选一天，不替用户猜。编辑页顶部「继续导入」复用同一弹窗，识别出的正文接在末尾。**拍照导入（2026-10-22 加，仅安卓）**：入口只放在导入弹窗内的「📷 拍照」按钮（日记页不放第二个入口，避免与「图片导入」冗余），走 `<input capture="environment">` 唤起系统相机（不装 @capacitor/camera，拿到的同样是一个 File）；拍完照片进弹窗队列，可连拍、可和相册选图混排。平台判断在 `src/platform/camera.ts` 的 `canUseCamera()`，桌面 / 浏览器不显示该按钮。**模型未配置时不再只显示一行小字**（模拟器里感知不到、像「点不开」），改成弹出带「去配置」按钮的窗口，点击直达 `/me/agent/ai`。

- **草稿删除进回收站（2026-10-22 加）**：还没落盘的草稿点删除时，先按当前日期创建一条、写入正文和天气、再标记删除，回收站里才找得到；空草稿（无正文无天气）直接退出，不留空条目。

- **按钮行套一层底（2026-10-21 加）**：**整行都是按钮**的地方（日记页的「新增/图片导入/批量/回收站」、日记编辑页的「返回/编号状态/保存/迁移/删除/编辑」、回收站的「返回/批量/清空」）统一套 `shared/ui/ToolbarRow.tsx`：`rounded-xl border border-line bg-surface-2 p-2`，即比页面底色亮半档、与卡片同层。这样"这一条是动作区、下面那块是内容"一眼分得开，不然一串按钮浮在页面底色上，按钮与内容糊在同一层，没有结构感也看不出主次。**不要滥用**：日期行、标签页行这类混着文字的行不套。**页头一律套**（2026-10-21 改）：原来只有带动作的页头才套，结果设置类的纯返回页与 AI 页视觉不一致；现在 `PageHeader` 不管有没有动作都套 ToolbarRow，返回行本身也算一条按钮行。

- **可访问性基线（2026-10-21 加）**：`Modal` 的 `label` 是必传项，面板带 `role="dialog"` + `aria-modal` + `aria-label`；打开时焦点进面板，Tab / Shift+Tab 只在面板内循环，Esc 或点遮罩关闭后焦点还给触发元素（`ConfirmDialog` 等 8 处调用点都补了 label）。提示条容器常驻 `role="status"` + `aria-live="polite"`，内容后插入才会被读屏念到；`ComboBox` 补了 `aria-expanded` / `aria-controls` / `aria-activedescendant`，选项带 id 与 `role="option"`；随记输入框用 `aria-label` 取占位文案。浅色模式 `--color-muted` 调深到 `#5f6677`、`--color-brand` 混 45% 深色，六个主题色下正文、次级文字与主题色文字都 ≥ 4.5:1。移动端主按钮 / 批量按钮用 `min-h-11`（44px）触控高度，桌面 `md:min-h-0` 保持紧凑；底栏高度由 `AppShell` 的 ResizeObserver 写进 `--sb-nav-h`，`BatchBar` 据此把自己抬到底栏上方。

- **i18n 规范（2026-10-23 立）**：中英双语，`shared/i18n/messages/{zh,en}.ts` 两份**类型必须对齐**（`MessageKey` 由 zh 推出，en 少一条就编译报错），`SUPPORTED_LOCALES = ['zh','en']`。三条硬规矩：
  1. **界面上任何一句用户能看到的文字都走 `t()`**，包括日期、星期、天气这类看起来"不是文案"的东西——它们是字符串，就必须可控。中文写死在组件里就是 bug（这一轮「是今天」「星期五」「晴/雨/阴」全是这么漏的）。
  2. **数据里存的是值，不是文案**：天气依旧存中文 `晴` / `晴→雨`，库里那串不因语言变，`normalizeWeather` 也靠中文匹配。所以是「key 函数 + 显示时翻译」：`weatherKey()` / `weatherText(states, t)`、`weekdayKey()` / `relativeDayKey()`，认不出的原样显示而不是丢字。
  3. **导出文件与 AI 提示词不跟界面语言变**，固定中文，用 `weatherLabel()` / `weekdayLabel()` / `relativeDayLabel()` 这些兜底函数（内部读 zh 文案）。照片识别、整理成日记的提示词同理。
  另外：`required` / `aria-label` / `title` 也属于用户可见文字，一并翻译。

- **覆盖层一律 `createPortal` 到 `document.body`（2026-10-30 定）**：`main.sb-scroll` 自己带堆叠上下文，弹窗 / 灯箱 / 助手抽屉挂在它里面时 `z-50` 也压不过同级且 DOM 靠后的底部导航——安卓上实测「标题被截断、保存按钮被底栏盖住」。现在 `Modal`、`ImageViewer`、`AssistantSheet` 都 portal 到 body，限高按视口算（`.sb-modal-panel` 用 `100dvh` 减安全区），长表单在面板内滚动。**新增弹窗不要直接写 `fixed inset-0`，走 `Modal`**；必须自绘的覆盖层也要 portal。

- **桌面托盘常驻（2026-10-23 加）**：Windows 端点关闭 = **退到托盘**，进程不退；真实退出只走托盘右键「退出应用」或系统关机（`before-quit` 放行）。托盘左键唤回窗口（窗口藏了以后必须留这个入口）。右键菜单：显示窗口 / 快速记一笔 / 退出应用。首次收进托盘弹一次系统气泡，之后不再打扰。**单实例锁**：重复启动只聚焦已有窗口，不新开第二个进程。**明确不要全局快捷键**（用户要求：不能影响其它软件），所以「快速记一笔」只从托盘进；小窗内的 `Ctrl+Enter` / `Esc` 只在窗口有焦点时生效，不算系统热键。快速记一笔是独立小窗（`/quick`，460×320 无边框置顶、不进任务栏、顶部标题条拖动），写完写库再通过 `db:notify` 让主窗口重查，写完即销毁窗口。托盘图标必须打进 asar（`build.files` 白名单里有 `package/windows/icon.ico`），否则打包后托盘直接塌。

- **日记页日期导航（2026-10-23 加）**：顶部日期行两端是 `‹` / `›`（`shiftDay(dateKey, ±1)`，月末日、年首日靠 Date 原生溢出），选到非今天时中间多一个「今天」按钮一键回到今天；点日期本身仍然打开日期选择器。**日期选择器要能看出哪天有东西**：有日记或随记的格子染 `bg-brand/15`（悬停加深），今天加 `ring-1 ring-brand` 内描边，选中仍是品牌实底（优先级最高，不再叠描边），底部配一行图例「■ 有记录 / ▢ 今天」。数据是弹窗打开时一次性拉 `everyEntry()` + `everyStamp()` 聚合成 Set，**回收站里的不算**，不做实时订阅。

- **随记条目交互（2026-10-23 改，用户拍板"点卡片进入编辑"）**：默认是**只读文本**（空内容显示灰色占位符），不再是一渲染就能打字的 textarea；**点内容区**进入编辑态，出现「保存 / 取消」，保存给 toast「已保存」，取消恢复进入编辑前的原文。**自动保存（600ms debounce）取消**，改由「保存」显式触发——否则点了取消但已经偷偷写库了。时间戳仍保留"点一下变输入框、改即存"。删除按钮 `stopPropagation`，不会误触发进入编辑。新建的随记直接进编辑态（带 autoFocus）。批量模式下编辑与删除都隐藏。

## 6. 目录结构

```
src/
├─ main.tsx / index.css        入口 / 设计令牌 + 纸·时间轴·横线格等 CSS 类
├─ app/                        路由（逐页懒加载 + 错误兜底）、主题、外壳、三个 Provider
├─ core/
│   ├─ db/                     数据库选择点、Dexie / SQLite 两套实现、变更总线
│   └─ utils/                  id.ts（ULID、短编号）、dateKey.ts（日期与格式化）
├─ platform/                   跨端能力：desktop.ts（Electron 桥）、saveFile.ts（导出落盘）
├─ shared/
│   ├─ i18n/                   语言上下文 + Provider + messages/zh.ts（先只出中文）
│   └─ ui/                     外壳与共用件：Modal、PageShell / Page / PageHeader、ToolbarRow、SettingCard/SettingRow、ConfirmDialog、Tab、BatchBar / BatchActions / useBatchSelect、ComboBox、buttonStyles、inputStyles、overlayStack(+useOverlayEntry)、useScrollLock
├─ features/                   业务模块（不反向依赖 app；core / shared / platform 不反向依赖 features）
│   ├─ ai/                      AI 网关：配置、客户端（唯一出口）、整理成日记
│   ├─ diary/                  日记 + 随记 + 回收站 + 导出（全部在这）
│   └─ home / health / finance / calendar / me / settings / assistant
electron/                      main.cjs（主进程）+ preload.cjs + database.cjs
package/windows/               Inno 打包相关
package/icons/                 全端透明图标生成脚本
.github/workflows/ci.yml       lint / typecheck / test / build
vitest.config.ts               单测配置：node 环境，只测纯逻辑
```

导入统一用 `@/...` 别名（`tsconfig.json` 的 `paths` + `vite.config.ts` 的 `alias`），不再写 `../../`；分层方向由 `eslint.config.js` 的 `no-restricted-imports` 兜住。

## 7. 已实现 / 未实现

**已实现**
- 普通日记：列表（日期写进 `?date=`，跨页面保留）/ 编辑 / **显式保存** / 锁定只读视图（按自然段渲染作文纸）/ 按天天气
- **随记**：一天一份的时间轴，时间可点改、按时间自动排序、"现在"标记
- **回收站**：日记与随记**分开**（页内切换、各自清空），支持恢复 / 彻底删除
- **批量多选**：三处都做了——日记列表与随记（全选/反选/取消、批量删除可撤销、移动日期、导出三格式）、回收站（批量恢复、批量彻底删除，彻底删除无撤销）
- **AI 网关最小闭环**：设置页里配厂商 / 服务地址 / 模型名 / API Key（7 家预设 + 自定义），「测试连接」给分步诊断。桌面端从主进程发请求、浏览器开发调试走 vite 转发（见 §2）
- **AI 设置页已改成表单**（2026-10-21）：左标签右控件四行；**服务商和模型都是下拉 + 可手填**；模型候选项从服务商 `GET /models` **实时拉取**（填完地址和 key 自动拉，也能点「刷新列表」）；自己填过的服务商会记在 `sb_ai_providers`，下次下拉里直接选
- **测试连接会多测一步「看图」**：文字通过后再发一张 64×64 的小图，判断这个模型收不收图片，结果存进配置的 `vision`（yes / no / unknown）。UI 上直接显示「✓ 支持识别图片 / ✗ 不支持识别图片 / 能力未测」
- **AI 整理成日记**：随记 → 一篇可编辑的日记草稿 → 确认后**进内存草稿**（随记不动，仍不落库），口气可切
- **图片导入（手写日记）**：日记页按钮 → 弹窗里「继续添加」选图、排页序 → 点「开始识别」逐张压缩到长边 1600 / JPEG 0.82 → 视觉模型返回结构化 JSON（正文 + 抬头日期 + 天气）→ 按缩略图页序合并成**一篇内存草稿**进编辑页（不写库），多页之间空一行。整批读出多个日期时先让用户挑一天；照片日期若不是列表当前那天，列表 URL 也切到那天。**图片不存**，日记仍是纯文本；模型没填 / 明确不支持看图时会在选图前就拦下来并给出去哪改的指引。失败页留占位并可当场重试，编辑页也能「继续导入」把新识别的正文接在末尾；日期认不出时才落回当前选中那天，模型没按 JSON 回时整段当正文兜底，优先保证日记不丢
- **数据与备份**：导出全部（含天气与回收站）、从备份恢复（合并、同 id 以备份为准、坏条目剔掉并报数）、桌面端可打开数据文件夹
- **导出**：Markdown / 纯文本 / JSON，浏览器直接下载
- **按天天气**（2026-10-21）：自由输入地点 → 先让已配置的 AI 联网查 → 未配置 / 超时 / 报错 / 回空时静默改用 Open-Meteo 直查（自动去「市 / 区 / 县」后缀）；结果在弹窗里标明「AI 联网」还是「程序兜底」。**2026-10-22 修**：未来超过 16 天的日期直接给出人话提示（预报接口本来就会 400）；预报接口抽风时过去日期会再试历史存档；查询中按回车不会重复发请求
- **多语言框架**（2026-10-21）：扁平 key + `{name}` 插值，先只出中文；导航、「我的」、通用弹窗 / 页头、设置、AI、数据与备份、日记模块（含随记 / 天气 / 日期选择 / 导出 / 图片导入 / 回收站）、首页、通用组件（ComboBox）、健康 / 经济 / 日历 / 助手占位页与悬浮助手已收口；数据层显示名（主题风味、主题色、悬浮球形象、AI 服务商与备注）也已 key 化，剩下的只有存进数据库的天气状态值。下一步新建 `en.ts`
- **工程化**（2026-10-21）：`@` 路径别名、路由逐页懒加载 + 错误兜底、分层依赖约束、43 个纯逻辑单测、GitHub Actions 跑 lint / typecheck / test / build
- 主题（深空 / 浅色）+ 主题色色板
- 悬浮球（桌宠，会自动贴边半藏）
- **Windows 桌面程序**：能跑、能打包成中文向导的安装程序

**未实现**
- 健康 / 经济 / 日历三个占位模块
- 英文等其它语言的文案（框架已就位，缺译文）

## 8. 环境结论（当前这台机器）

| 项 | 状态 |
|---|---|
| Node / npm | v24.16.0 / 11.13.0 ✅ |
| Python | 3.13.10（装过 fonttools，用于字体子集化） |
| **Android Studio** | 已装，自带 **JBR 21** |
| **JDK** | **17 与 21 都已装**；⚠️ 但系统默认 `java` 是 **1.8**，构建 Android 时必须指到 17+ |
| Android SDK | `D:\Android\Sdk`，`adb` 1.0.41 可用 ✅ |
| Inno Setup 6 | 已装（`C:\Program Files (x86)\Inno Setup 6\ISCC.exe`）✅ |
| WebView2 | 已装（Win11 自带）✅ |
| Rust / cargo | ❌ 未装（只有要用 Tauri 才需要） |
| VS C++ 工具链 | ❌ 未勾（同上，`VC\Tools\MSVC` 为空） |
| winget | v1.29.380 可用 ✅ |
| 网络 | ⚠️ **GitHub 直连不通**；npm registry、jsdelivr、npmmirror、ghproxy.net 可用 |
| 磁盘 | C 约 49.6 GB 空闲 / D 约 70.3 GB 空闲 |

## 9. 踩过的坑与解法（照抄能省很多时间）

| 坑 | 现象 | 解法 |
|---|---|---|
| GitHub 直连装 Electron | `Electron failed to install correctly` / `fetch failed` | `.npmrc` 里配 `electron_mirror` 与 `electron_builder_binaries_mirror` 指向 npmmirror |
| electron-builder 打包 | `EPERM: rename win-unpacked.tmp -> win-unpacked` | 配 `electronDist` 直接复用 `node_modules/electron/dist`，不走解压重命名 |
| PowerShell 5.1 跑 .ps1 | 中文注释把引号搞乱、`ConvertFrom-Json` 报错 | **脚本必须存成 UTF-8 带 BOM**；读 json 要显式 `-Encoding UTF8` |
| 字体在桌面壳里 404 | 手写体不生效 | 字体从 `public/` 挪到 `src/assets/`，交 Vite 处理；Vite `base` 改 `'./'` |
| 开发能跑、打包白屏 | （被 `app://` 协议提前规避） | 不用 `file://`，注册自定义标准协议 |
| npm 11 警告 | `Unknown project config "electron_mirror"` | 忽略即可，功能正常；未来 npm 大版本可能不再支持这种写法 |
| React StrictMode | 开发时 `useEffect` 会跑两遍 → 弹窗一打开就发两次 AI 请求，白花 token | 用 `useRef` 挡第二次（`AiComposeDialog` 里就是这么干的） |
| 提示词把"缺失"当事实 | 随记没记天气时，提示词里写「天气：没记」，模型就真写了一句「今天也没记天气」 | **没给的信息不要出现在提示词里**，而不是给一个"没记"的占位值 |
| 想单独验一段 TS 逻辑 | 不想为一次验证装 esbuild | 现在有 vitest：纯逻辑写 `*.test.ts`，`npm test` 跑；一次性脚本仍可用 `node_modules/.bin/jiti <脚本.cjs> <某个.ts 的绝对路径>`（jiti 能直接 require TS 文件并解析无后缀的相对导入），跑完就删 |
| **目录名里的不可见字符卡死 Java** | 旧项目目录名第一个字符是 `U+200C`（零宽非连接符，肉眼看不见）。Java 把路径转成 `?` 后报 `Unable to access jarfile`，**Gradle / Android 构建全部失败** | **已治本**：2026-10-20 整个项目搬到 `D:\File\idea\trae\starburst_recorder`，新路径全 ASCII，`assembleDebug` 直接跑通（37 秒）。当初的临时办法是建目录联接 `New-Item -ItemType Junction -Path D:\sb_probe -Target <项目目录>` 再在联接里构建——**别再往带不可见字符的路径上放项目**，长教训 |
| Inno Setup 压缩超长路径 | 打包到最后一步报「系统找不到指定的路径」 | `electron-builder` 把 `@capacitor/*` 自带的 Android 构建产物也装进去了，路径超过 Windows 260 字符上限。`package.json` 的 `build.files` 里排除 `node_modules/@capacitor/**`（Windows 端运行时用不到，前端已打进 `dist`） |
| 目录被占用导致改名失败 | `Rename-Item` 报 `The process cannot access the file because it is being used by another process`，命令行里查不到占用者 | 编辑器/终端把这个目录当工作区开着就会占住。**改名别硬来，直接复制到干净路径**（robocopy `/E /MT:16 /R:1 /W:1`，1.1 GB 约 3 分钟）更省事 |
| **两条打包线并存，出成两个安装器**（2026-10-23） | 项目里同时存在 `desktop:pack`（electron-builder 的 `nsis` target）和 `desktop:installer`（Inno Setup），随手跑前者就冒出一个 NSIS 的 `星芒记录者 Setup 0.1.0.exe`，和 Inno 的产物长得几乎一样，用户分不清 | 已治本：删掉 `build.win.target` / `build.nsis`，`desktop:pack` 改成 `--dir` 只产免安装目录。**一个交付物只能有一个生产入口** |
| 版本号双源漂移 | `package.json` 是 `0.1.0`，`android/app/build.gradle` 还写着 `versionCode 1` / `versionName "1.0"`——安装版和 APK 报出来的版本号对不上 | 改版本时必须同时改 `package.json` 和 `android/app/build.gradle`。**打包前先比一遍这两处** |
| Android 打包靠记忆三步 | 只 `npm run build` 没跑 `cap sync`，APK 装上去还是旧代码（这个坑犯过一次） | 固定顺序 `npm run build` → `npx cap sync android` → `gradlew.bat assembleDebug`，一步不能省 |
| Electron 主进程读的静态文件被打包丢掉 | 托盘图标打包后消失、`app.getAppPath()` 下找不到文件 | `build.files` 是白名单，新增任何主进程要读的资源都得显式加进去 |

## 10. 被否决的方案（别再走一遍）

| 方案 | 为什么否决 |
|---|---|
| 发布 web 端 | 明确只做 Windows + Android 两种程序 |
| Python + pywebview 封装 | 产物大小/内存不比 Electron 好，维护成本全落到自己身上 |
| Inno Setup 直接"把网页做成程序" | 它只是安装包生成器，必须已有 exe 才有意义 |
| `file://` 加载页面 | origin 是 opaque，存储/模块/网络都会出问题 |
| 全端一次性换 SQLite | 桌面端已于 2026-10-21 完成；Android 需要原生插件 + 真机验证，等桌面跑稳再单独做 |

### 换 SQLite 的进度

- ✅ **桌面端（2026-10-21）**：`node:sqlite` + 主进程 `electron/database.cjs` + `db:call` 白名单 + 渲染层 `sqliteStore`；`core/db/live.ts` 改为自实现 `useLiveQuery`，由 `withChangeBus` 在写成功后广播。老数据不自动迁移，靠设置页「旧版数据」卡片手动搬一次。
- ⏳ **Android**：还没做。要用 `@capacitor-community/sqlite`（原生插件 + 改安卓工程），得真机验证；**等桌面这版跑稳再动**。
- 当初的三个触发条件（担心丢数据 / 数据量大 / AI 扫历史）里，第一条已经成立——一个能自己复制走的 `starburst.db` 就是理由。
- 浏览器开发环境始终走 Dexie：`node:sqlite` 只存在于 Electron 主进程，页面不该假装自己有文件系统。

## 11. 下一步候选

1. **手机 APK 收尾**（✅ 2026-10-21 全部完成：图标、实体返回键、状态栏/安全区、WebView 导出，四项都端到端验过）
2. **AI 本周回顾（周报）**：拿一周的日记+随记合成一篇「这周发生了什么」，跟「整理成日记」共用同一套网关
3. **Android 换 SQLite**（`@capacitor-community/sqlite` + 真机验证；桌面的实现可当参照，范围见 §10）
4. **补英文**：新建 `en.ts`、在 `context.ts` 登记语言并在设置页加切换入口
5. **可选的小整改**：给 package.json 加顶层 `productName`，让桌面端的数据目录变成「星芒记录者」——代价是要迁移一次现有桌面数据，所以先不动

> **完整路线清单（19 项，含参考开源项目与许可红线）另见根目录 [docs/ROADMAP.md](docs/ROADMAP.md)。**

## 12. 协作约定

- **小步走**：一次只做一小步，做完实测给你看，别一次性铺开
- **未经许可不提交**；提交时 commit message 写清"为什么"
- 功能入口配 emoji / 图标
- 界面分隔线、行线长度**不写死**，按显示宽度自适应
- 删除操作：全局危险色 + 二次确认 + 撤销提示条
- 动手前先把设计讲清楚，等你拍板

## 13. 家庭系统与账户（方向已定，还没动手）

**点子**：把健康模块分享给父母亲友——他们连上我自己搭的服务器注册账户，做一个家庭系统，成员之间互相查看各自「开放」的那部分，好关注家人的饮食作息。

**已定的四条**（2026-10-20）：

1. **架构路线：本地优先 + 可选共享层。** 日常仍然离线可用、数据仍然在各自机器上；「共享」是一个**可选的**同步/聚合层，只上传成员自己勾选的那部分。这样保住「数据全在自己手里」这个身份——参考 SiYuan Sync / Obsidian Sync 的模式。
2. **家庭定位：互相开放，双向都能看。** 不是「我盯着家人」，是对称的——你也愿意他们看到你的。
3. **默认权限：全不共享，自己一项一项勾。** 加入家庭后什么都不开放。理由：默认开放最容易被反感，用两天就没人用了。
4. **顺序：先手机 APK → （以后）健康模块 → 再谈账户与共享。** 账户系统不是当前的前置；**健康模块才是家庭共享的前置**（它现在还是空壳）。

**抄作业清单（别自研）**：

- 同步层的形态抄 **SiYuan 思源笔记**（本地内核 + 可选端到端加密同步 + Docker + 桌面/手机），这是与目标最像的开源项目
- 健康/饮食的数据模型抄 **wger**（workout + 营养 + 体重，多用户，REST API）；食物库直接用 **Open Food Facts**
- 共享权限的交互抄 **Apple Health 共享**（自己勾要共享哪些数据类型、最多 5 人、随时可停）+ **Immich Partner Sharing**（整体或选定部分开放给指定用户）
- 账户后端优先考虑 **PocketBase**（单二进制、自带账号与权限、**备份=拷一个文件**）；Supabase 自托管要 12+ 个容器、Appwrite 约 15 个，家庭规模不值当

**没抄到的**：没有任何开源项目同时做「饮食作息 + 家庭共享」，这一层得自己造——但权限模型的形状照抄上面两家。

**伦理红线（写下来免得以后忘）**：「关注父母饮食」离「监控父母」只有一步。任何「我默认能看到他们什么」的设计都算越线。

## 14. 记忆库交接（2026-10-20 搬迁到 `D:\File\idea\trae\starburst_recorder`）

工具自带的记忆库是按**工作区路径**索引的（文件夹名 = 路径 + 路径哈希），换路径后就读不到旧的那一份。
原始记忆文件仍留在旧路径的记忆库里（没有删），但**从今往后只认这份文档**——所以把记忆里还没写进本文件的约定摘到下面。

**长期计划与方法论**

- 以后用 **GitHub Pages** 做项目官网
- **动手做新功能前，先去 GitHub 找同类开源项目**；有成熟实现就抄作业，不自研（清单见 §13）
- 项目数据存在浏览器/桌面/手机的各自配置目录里，**不在项目文件夹内**；跨机器搬迁只能靠「导出 → 导入」

**界面补充约定（§5 之外的）**

- 导航栏要有分隔线；**品牌标题区与首页入口之间那条分隔线单独处理**；品牌区背景比导航其他区域更深，且跟随主题色
- 日记列表条目与编辑页内容区是**四边封闭的完全矩形**，不是只用分割线
- 日记编辑页日期行三栏：**日期靠左、星期居中、天气按钮靠右**
- 日记模块功能按钮**两端对齐**：左侧「新增 / 图片导入 / 批量」，右侧「回收站」
- 日记锁定态靠**纸面压暗**区分，不加额外文字说明
- 日期选择器：选中日要有显眼的矩形底色；点年月可手动输入；底部要有「回到今日」
- 全局提示条是通用机制，各类操作结果提示都复用它

**原始记忆已落到本机、不进仓库（2026-10-20 追加）**

旧记忆库里的原始文件已**原样搬到 `.local/ai-memory/`**（与源逐份哈希一致）：`project_memory.md`（硬约束 / 工程约定 / 教训）+ `2026-10-18`、`2026-10-19`、`2026-10-20` 三天的 `topics.md` 与 `session_memory_*.jsonl`。

**定位：AI 记忆属于本机环境资料，不是项目开发内容，所以不提交**（`.gitignore` 已忽略 `.local/`）。好处是与 Trae 的路径索引解绑——**换路径照样能读**（代价是不随仓库分发，换机器要把这个文件夹一起带走）。习惯上仍以本文件为**人读版**依据，`.local/ai-memory/` 是**原件存档**。

（另：Trae 的**会话正文**存在 `%APPDATA%\Trae CN\ModularData\ai-agent\database.db`，该库**已加密**，本地读不出也搬不了；会话快照按会话 id 存在 `snapshot\<sessionId>\v2\.git`，不受路径影响。）

## 15. 当前状态快照（2026-10-20 搬迁会话结束时）

**这一节的用途**：旧目录那条会话在搬迁后就被删掉了，所以把「此刻改动到哪、下一步干什么」定格在这里。

**工作区有一批未提交的改动**（上次提交是 `395bbc4` 数据与备份）：

| 改动 | 说明 |
|---|---|
| `capacitor.config.ts`（新） | 手机壳配置，`appId` 与桌面端共用 `com.starburst.recorder` |
| `android/`（新，未进仓库） | Capacitor 生成的 Android 工程；**要不要进仓库、`android/app/build` 与 `.gradle` 怎么忽略，还没定** |
| `src/core/db/live.ts`（新） | **数据层留口**：页面订阅数据一律从这里拿，以后换存储只改这个文件 + `db.ts` + `diaryRepo.ts` |
| 7 个页面文件 | import 从 `dexie-react-hooks` 改到 `live.ts`（纯改名，无行为变化） |
| `package.json` / `package-lock.json` | Capacitor 相关依赖 |
| `src/shared/ui/` 一批（新） | **壳与共用件的封装（2026-10-21）**：`Modal`（弹窗外壳，5 个弹窗改走它）、`PageShell`（原 `SettingSubPage` 改名）/ `Page` / `PageHeader`（容器与页头拆开）、`inputStyles`（输入框外观）、`overlayStack` + `useOverlayEntry`（覆盖层登记簿，供返回键用） |
| `src/app/androidBack.ts`（新） | 安卓实体返回键的口径与接线（纯函数 + hook，见下方「手机端」那条） |
| 各页面的返回入口 | 统一换成实心红 `BACK_BUTTON`（PageShell / 日记编辑页 / 回收站三处），`SOLID_BUTTON` 只留给「新增 / 记一笔 / 保存」这类主操作 |

**手机端（Capacitor）已验证到哪**：

- 已能构建并装机跑通：`assembleDebug` 成功后 `adb install` 到雷电模拟器（`emulator-5554`，Android 14 / API 34），启动正常、界面完整、中文正常
- **从新路径可以「直接」构建，不再需要 `D:\sb_probe` 那条联接**（37 秒，123 个任务）

**手机端剩余待做**（按优先顺序）：

1. ✅ **应用图标（2026-10-20 完成）**——设计定为「星尘轨道 + 黑洞镂空 + 中心星芒」，脚本换成 `package/icons/make-icons.ps1`（一套画法出全端、透明底、每档单独渲染）。Windows `.ico` 六档 + Android legacy PNG 五档都已生成并实测：从新 APK 里抠出来的图标 **192×192、透明 86.9%、四角 alpha 全 0**。**Android 的自适应图标是刻意不上**（背景层必须不透明，就失去透明剪影），详见 §3「应用图标」
2. ✅ **实体返回键接到路由（2026-10-21 完成）**——口径：**先关弹窗 → 再回上一级 → 到了首页再按一次退出**（弹窗与助手的抽屉都登记进 `shared/ui/overlayStack.ts` 这份覆盖层登记簿；退出只认 2 秒窗口，提示复用全局提示条）。代码在 `src/app/androidBack.ts`：`createBackHandler` 是不碰 React / Capacitor 的**纯函数**，所以口径能在 dev 控制台里直接跑。**已验**：8 项断言全过（弹窗优先、关不掉的层会挡住返回键、无历史时回首页兜底、两次按退出的窗口与过期重算）。**未验**：无。真机（雷电模拟器 Android 14 / API 34）已按四条口径全验：首页按一次只提示不退出、子页按一次回上一级、弹窗开着时只关弹窗、首页 2 秒内连按两次退出到桌面（2026-10-21 验完）
3. ✅ **状态栏 / 刘海安全区（2026-10-21 完成）**——关键发现：**Capacitor 8 自带 `SystemBars` 插件**（logcat 里能看到 `Registering plugin instance: SystemBars`），不需要再装 `@capacitor/status-bar`。它的 `style` 默认是 `DEFAULT`＝跟着**系统**深浅模式走，我们的应用固定深色主题，于是系统浅色时就成了「浅灰条 + 深色图标」——那条突兀的灰条是这么来的，不是我们的 CSS。修法三处：① `capacitor.config.ts` 的 `plugins.SystemBars.style = 'dark'`（深底浅图标）+ `initialViewportFitValueHint: 'cover'`（一上来就按 viewport-fit=cover 处理，省一次重排）；② `styles.xml` 的 `windowBackground` 也给 `#0a0d12`（窗口底色露出来时不是浅灰）；③ 页面侧 `AppShell` 加 `pt/pl/pr-[env(safe-area-inset-*)]`，配合已有的 `viewport-fit=cover`，Android 15 强制边到边时由它把内容让开（底部仍归 nav 的 `pb`）。另加 `windowLayoutInDisplayCutoutMode=shortEdges`，横屏可画进刘海、靠左右 inset 让位。**已知取舍**：状态栏颜色是钉死的深色，应用切到浅色主题时状态栏仍是深的（图标浅色，读得清）；要跟着主题变，就得从 JS 调 `SystemBars.setStyle`。
4. ✅ **导出在 WebView 里可用（2026-10-21 完成）**——**发现真 bug**：原来全站导出都用 `<a download>` + blob，安卓 WebView **根本不处理**（blob 生成了、`a.click()` 也执行了，`/sdcard/Download` 里什么都没有），而提示条照样说"已导出"——等于骗用户。修法：给安卓写了一个小型原生插件 `SaveFilePlugin`（`android/app/src/main/java/com/starburst/recorder/`），走系统自带的 **SAF 保存对话框**（`ACTION_CREATE_DOCUMENT`）：用户在系统里挑位置、我们只负责写字节，**不需要任何存储权限、也不依赖装了哪些 App**。
   - 为什么不用分享面板（`@capacitor/share`）：实测这台机器上没有任何应用能接收 `application/json`，面板直接提示「没有应用可执行此操作」——备份能不能存下来居然取决于装了啥。已把 share / filesystem 依赖卸掉，只留这个自写插件。
   - 为什么不用 Filesystem 写公共目录：Android 11 起分区存储，公共 Documents/Downloads 不给写（要么 `MANAGE_EXTERNAL_STORAGE`，Play 会拒）。
   - **历史验收（2026-10-21，JSON 版本）**：点「导出全部数据」→ 弹系统保存框（默认目录「下载」、文件名带时间戳）→ 点保存 → 文件落到 `/sdcard/Download/星芒记录者-备份-*.json`（内容为合法 UTF-8 JSON）→ 返回应用、路由不丢；取消则提示没有保存。2026-12-05 默认格式已改为 ZIP，当前修改尚未在真机 / 模拟器端到端验收。
   - 文案也跟着改准了：不再说"文件会直接下载下来"，改成"手机上弹系统保存框、电脑上直接下载"。
5. ✅ **手机端收尾全部做完（2026-10-21）**——图标、实体返回键、状态栏/安全区、导出可用，四项都已在本机模拟器上端到端验过。

- **性能：别凭感觉调，先量（2026-10-21）**。手机壳开了 WebView 远程调试（`webContentsDebuggingEnabled: true`），于是可以直接用 DevTools 协议量真实帧间隔：
  ```
  $p = (adb shell pidof com.starburst.recorder).Trim()
  adb forward tcp:9222 localabstract:webview_devtools_remote_$p
  # 然后 node 脚本连 ws://127.0.0.1:9222/json/list 里的 webSocketDebuggerUrl
  ```
  批量测出来的事实：静止 / 路由切换 / 30 与 200 张纸条滚动 / 4x CPU 降速，**全部 8.3ms 满帧、零掉帧**；冷启动首绘 108ms、无长任务。**逐项交互（点「日记」日期开弹窗、关弹窗、切随记/日记标签、进主题页、返回上一级、进设置菜单）点完到画出下一帧都是 15～17ms，即恰好 2 帧（1 帧处理 + 1 帧绘制），全程零长任务**——这已经是 120Hz 下 React 应用的地板，没有可再压的余量。**唯一的真问题是两处**，都已修：
  1. **`.ruled` 的 `background-attachment: local`**：横线区不自己滚动（是外层 `.sb-scroll` 在滚），`local` 只会让外层每滚一帧重绘整块横线 → 实测滚动时掉一帧（33ms）。删掉后 196 帧零掉帧，视觉完全一样。
  2. **日记编辑器的 `textarea` 自己内部滚动**（`rows={16}`，可视 512px、内容 1856px）：三个后果——横线格与文字对不上、手机上在框内拖动滚的是输入框（"卡住"的感觉）、长日记变两层滚动。加 `field-sizing-content` 让输入框随内容长高、整页滚，`rows={16}` 留给不支持的引擎兜底。修完横线对齐、长文滚动零掉帧。
  > 结论口径：**体感卡 ≠ 应用掉帧**。雷电把虚拟屏幕报成 120Hz（每帧 8.3ms 预算），而宿主窗口若只有 60Hz，就会看到"隔帧"的顿感；SurfaceFlinger 采样确认应用确实以 8.3ms 稳定出帧。要判断是不是应用的问题，先跑上面这套量法，别看模拟器窗口的感受。

**环境快照**：dev server 在 5173 常驻（用户要求别停）；模拟器 `emulator-5554`（横屏 1280×720，可 `settings put system user_rotation 3` 转竖屏验手机布局）；`JAVA_HOME` 必须显式指到 `C:\Program Files\Java\jdk-21`（系统默认是 1.8）；`adb` 在 `D:\Android\Sdk\platform-tools`；雷电装在 `C:\leidian\LDPlayer14`（启停用 `ldconsole.exe launch/kill --index 0`）；**改完 web 代码要 `npm run build` → `npx cap copy android` → `gradlew assembleDebug` → `adb install -r` 才进得去手机**。

- **悬浮球默认隐藏（2026-10-21 改）**：它现在是**占位**（点开只会说"AI 还没接入"），摆在右下角既是误导、又容易被当成多出来的鼠标指针（它带 `cursor-grab`，悬停时鼠标变抓取手型），所以平时不渲染。想看它：地址加参数 `?ball=1`（如 `http://localhost:5173/?ball=1#/diary`），或控制台 `localStorage.setItem('starburst.debug.ball','1')` 后刷新；关掉就 `removeItem`。开关都在 `src/app/debugFlags.ts`，**默认全关**——以后再加调试开关往这里放，别散在页面里。

**旧目录已清理（2026-10-29）**：核对过新路径的 git 历史、`android/`、`capacitor.config.ts`、`src/core/desktop.ts`（已搬到 `src/platform/desktop.ts`）和两份文档，确认无遗漏后执行——旧项目整体挪到 `D:\File\archive\starburst_recorder_20261029`（保留可回退，确认不要了再整个删），临时联接 `D:\sb_probe` 已删除。



## AI 协作与界面排版约定（2026-11-02）

本项目采用小步、可追踪的 AI 协作流程，要求与完成标准见 [`AGENTS.md`](../AGENTS.md)。可复用技能保存在本机：`D:\File\doc\skills\vibe-coding-guardrails\SKILL.md` 与 `D:\File\doc\skills\settings-layout\SKILL.md`。设置界面遵循分组标题和留白建立层级，简单偏好行左右布局，复杂表单上下布局；复用项目组件与 i18n，并检查窄屏。
