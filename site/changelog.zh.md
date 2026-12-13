## 1.0.3 · 2026-12-13

AI 助手长对话不再受 60 条消息上限影响。对话改存 IndexedDB，旧存档会在启动时安全迁移；备份和云同步仍包含完整对话。

### 改进

- **延续长对话**：超过 60 条的历史刷新后仍保留；模型请求仍按上下文窗口压缩，设备存储容量仍是实际边界。
- **存储异常提示**：会话写入失败时，助手会提示先导出备份，避免把未保存内容误认为已存档。

升级会迁移旧版仍保存的消息；旧版本已经裁掉的更早消息无法恢复。

### Android 更新

1.0.3 沿用 1.0.0 的包名与签名，可覆盖更新 1.0.0、1.0.1 和 1.0.2 并保留应用数据。0.27.0 及更早版本请按迁移公告操作。

### 下载

- Windows 10/11：[starburst-recorder-1.0.3-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3-setup.exe) · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3-setup.exe)
- Android 10 以上：[starburst-recorder-1.0.3.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3.apk)（与 1.0.0 相同签名） · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3.apk)

## 1.0.0 · 2026-12-13

AI 助手完整页面的底部操作区更紧凑，让对话内容能多显示一些。常用操作仍可直接使用，健康提示与 AI 说明合并成一条脚注；悬浮助手布局不变。

### 改进

- **收紧完整页助手底栏**：减少底部留白与模式栏间距，合并健康提示和 AI 说明；计划、深度思考、附件、引用、技能和发送入口均保留。

- **训练动作按保存的名称识别**：动作标签、历史对比和训练趋势使用记录中显示的名称，助手也按这个名称显示训练动作。
- **云服务进入准备阶段**：更新私有服务器、邮箱认证和双端恢复的实施计划。云同步暂未开放，记录仍保存在本机。

### Android 升级前请备份

1.0.0 计划使用新的 Android 签名，同包名的新包无法覆盖原版。请保留旧应用，等待迁移通知。提前在「我的 → 设置 → 数据与备份」选择「导出数据…」，勾选全部分区，把 ZIP 保存到应用目录之外并另存一份。保管加密口令，并在另一安装环境确认能恢复后，再安排卸载。

### 下载

- Windows 10/11：[starburst-recorder-1.0.0-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.0/starburst-recorder-1.0.0-setup.exe) · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.0/starburst-recorder-1.0.0-setup.exe)
- Android 10 以上：[starburst-recorder-1.0.0.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.0/starburst-recorder-1.0.0.apk)（正式签名） · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.0/starburst-recorder-1.0.0.apk)

## 0.27.0 · 2026-12-12

助手现在可以直接帮你修正已经录入的记录：改日期、补打卡、关联套餐、追加照片、按标签整理食物，训练也能只改其中一个动作，改错了还能撤销。

### 新增

- **助手修改已有记录**：日记、随记、收支、摄入、睡眠、称重都可以挪到新日期。确认卡会同时显示原日期和目标日期；目标日已有记录时只提示冲突，不覆盖。
- **训练局部修改**：按动作修改组数、重量、RPE 和动作名，不用重建整条训练，撤销后相邻动作保持原样。
- **负重模式**：训练组可标记负重、辅助、自重。辅助重量保留在记录里，但辅助与自重只计组数和次数，不计入外部负重容量；旧记录不会被猜测成某种模式。
- **摄入关联套餐**：新增或修改摄入时可指定套餐，按当时的营养快照落库；之后修改套餐不会回写历史摄入。
- **追加聊天附件**：把本轮对话中明确指定的图片追加到已有日记、随记、收支、食物或套餐；只接受真实存在的本地附件，拒绝任意链接。
- **食物标签**：助手新增或修改食物时可以带标签，之后能按标签搜到；省略标签保持原样，明确传空才清空。
- **日程补打卡**：可以给指定发生日补文字、照片和实际打卡时间，不影响其他日期，撤销也不会抹掉别处的打卡。
- **记忆精确改删**：同文记忆也能按 ID 只改或只删其中一条；旧的按文本匹配入口只在唯一匹配时生效。
- **回收站恢复**：有回收站的记录类型可按类型和编号恢复；目标已变化或与现有记录冲突时不会谎报成功。
- **「我的」同步入口**：新增「同步服务」入口，直接显示当前是本机模式还是已开启同步。

### 改进

- **「记录」菜单键盘操作**：上下键选择、回车进入，退出后焦点回到原来的按钮。
- **排序统一**：预设、随记、训练在桌面 SQLite 与浏览器 Dexie 下顺序一致，回收站里的食物合并规则也统一。
- **导出弹窗回焦**：导出完成或取消后焦点回到触发按钮，键盘操作不断线。
- **更新检查**：修复更新插件重复注册，避免同一次检查被处理多次。

### 修复

- **子页面报错不再带走导航**：单个子页面渲染失败只影响内容区，底部导航和返回入口仍然可用。

### 下载

- Windows 10/11：[starburst-recorder-0.27.0-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.27.0/starburst-recorder-0.27.0-setup.exe) · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.27.0/starburst-recorder-0.27.0-setup.exe)
- Android 10 以上：[starburst-recorder-0.27.0.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.27.0/starburst-recorder-0.27.0.apk)（正式签名） · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.27.0/starburst-recorder-0.27.0.apk)

## 0.26.5 · 2026-12-11

助手多选更容易点选，完整页面也有更宽的对话和输入空间。

### 改进

- **多选操作更顺手**：完整页面和悬浮助手使用一致的复选框与点击区域，工具按钮间距更清楚。
- **完整页面对话区加宽**：长问题和回答能使用更多屏幕宽度，输入框也随之加宽；悬浮助手维持原有紧凑尺寸。

### 下载

- Windows 10/11：[starburst-recorder-0.26.5-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.5/starburst-recorder-0.26.5-setup.exe) · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.5/starburst-recorder-0.26.5-setup.exe)
- Android 10 以上：[starburst-recorder-0.26.5.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.5/starburst-recorder-0.26.5.apk)（正式签名） · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.5/starburst-recorder-0.26.5.apk)

## 0.26.3 · 2026-12-11

AI 助手不再按 30 段会话上限裁剪历史，本机现有会话、备份恢复和融合导入都会保留完整会话列表。单段对话仍保留最近 60 条消息；总容量受设备可用存储空间限制。

### 改进

- **取消会话总数上限**：新建、分叉、读取、备份恢复和融合导入都不再按会话数量删除记录。既有记录会随旧版本数据正常升级读取。

### 下载

- Windows 10/11：[starburst-recorder-0.26.3-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.3/starburst-recorder-0.26.3-setup.exe) · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.3/starburst-recorder-0.26.3-setup.exe)
- Android 10 以上：[starburst-recorder-0.26.3.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.3/starburst-recorder-0.26.3.apk)（正式签名） · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.3/starburst-recorder-0.26.3.apk)

## 0.26.2 · 2026-12-09

AI 模型新增和编辑表单关闭前会保护未保存内容，避免误触导致配置草稿丢失。

### 修复

- **保护未保存的模型配置**：修改配置后按 Esc、点取消或右上角关闭，会先询问是否放弃；选择继续编辑会保留当前输入，确认放弃后才关闭。

### 下载

- Windows 10/11：[starburst-recorder-0.26.2-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.2/starburst-recorder-0.26.2-setup.exe) · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.2/starburst-recorder-0.26.2-setup.exe)
- Android 10 以上：[starburst-recorder-0.26.2.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.2/starburst-recorder-0.26.2.apk)（正式签名） · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.2/starburst-recorder-0.26.2.apk)

## 0.26.1 · 2026-12-09

睡眠记录现在把夜间清醒计入实际睡眠时长，并以分期时间轴展示深睡、浅睡、快速眼动和夜醒。

### 改进

- **睡眠分期与夜醒**：完整分期按深睡、浅睡、快速眼动之和计算总睡眠；分期不完整时扣除已知夜醒。卡片展示各阶段时间轴和夜醒起止时刻。
- **AI 睡眠识别**：读取夜醒分钟与可辨认的分期区间；曲线估算会标记并可校对，历史汇总不会伪造时间顺序。

### 下载

- Windows：[starburst-recorder-0.26.1-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1-setup.exe) · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1-setup.exe)
- Android：[starburst-recorder-0.26.1.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1.apk) · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1.apk)

## 0.26.0 · 2026-12-08

训练记录新增模板、最近训练复用和近 30 天动作进步查看；安卓备份导出显示文件写入大小；Windows 局域网服务器可显示连接二维码并复制地址。

### 新增

- **训练模板和动作进步**：保存常用训练以便再次套用，查看近 30 天动作趋势并和上次训练比较。个人自定义动作有稳定标签，旧记录也能接续匹配。
- **复用最近训练**：快速沿用上一场的动作和组数，仍可修改后再保存。
- **局域网连接快捷操作**：Windows 为每个服务器地址显示二维码并提供复制，Android 扫码自动填入地址；证书指纹核对和一次性配对仍需完成。

### 改进

- **安卓备份导出进度**：选定文件位置后显示已写入大小，完成、取消或失败都会反馈。ZIP 格式不变，仍支持导入旧版 JSON。

### 提示

- **同步仍在验收**：局域网配对、上传和恢复还需两台设备验证，暂不能作为唯一备份。官方云服务尚未开放，记录不会自动上传到官方云端。

### 下载

- Windows 10/11：[starburst-recorder-0.26.0-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.0/starburst-recorder-0.26.0-setup.exe) · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.0/starburst-recorder-0.26.0-setup.exe)
- Android 10 以上：[starburst-recorder-0.26.0.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.0/starburst-recorder-0.26.0.apk)（正式签名） · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.0/starburst-recorder-0.26.0.apk)

## 0.25.1 · 2026-12-05

新建日记首次保存更直接；搜索随记会进入对应日期的随记标签；周任务默认选择起始日期对应星期，悬浮 AI 助手会避开可交互控件。

### 改进

- **日记首次保存**：新建日记首次保存会创建当前编辑日期的正式记录，保存后继续编辑；“另存为”仍可选择其他日期。
- **搜索随记**：点击随记搜索结果后，直接打开对应日期的「随记」标签。
- **周任务默认星期**：创建周重复任务时，默认选中起始日期对应的星期；手动选择星期后，修改日期不会覆盖选择。
- **悬浮助手避让**：页面滚动或内容变化后，悬浮 AI 助手会在可视区域内避开按钮、链接和输入控件。

### 下载

- Windows 10/11：[starburst-recorder-0.25.1-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.25.1/starburst-recorder-0.25.1-setup.exe) · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.25.1/starburst-recorder-0.25.1-setup.exe)
- Android 10 以上：[starburst-recorder-0.25.1.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.25.1/starburst-recorder-0.25.1.apk)（正式签名） · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.25.1/starburst-recorder-0.25.1.apk)

## 0.25.0 · 2026-12-05

融合导入可逐条挑选备份记录，备份操作会清楚报告进度与结果；睡眠识别支持多张截图，Windows 托盘增加常用入口。

### 新增

- **逐条挑选融合记录**：融合导入时逐条查看备份中的记录。备份独有记录可选择导入或跳过；与本机冲突的记录可选择保留本机或使用备份。选择只作用于对应记录；偏好设置仍按原分区处理。
- **睡眠多图识别**：最多选择三张截图，一次识别同一晚的互补数据；确认预填内容后再保存。截图只发送给已配置的 AI 服务，不写入睡眠记录。
- **桌面托盘快捷操作**：Windows 托盘菜单可打开今日清单、快速记一笔、导出或融合导入备份，并切换开机自启动；菜单跟随应用语言。

### 改进

- **导入导出反馈**：显示当前处理阶段，以及完成、取消或失败结果；备份和记录导出都能看到明确反馈。

### 下载

- Windows 10/11：[starburst-recorder-0.25.0-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.25.0/starburst-recorder-0.25.0-setup.exe)
- Android 10 以上：[starburst-recorder-0.25.0.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.25.0/starburst-recorder-0.25.0.apk)（正式签名）

## 0.24.1 · 2026-12-05

备份默认改为压缩 ZIP，降低安卓大数据导出时的内存占用；TDEE 推算以近期记录为主。

### 改进

- **ZIP 备份**：完整备份与导入前快照默认保存为 ZIP；图片单独存放并校验完整性，安卓分块写入。新版本仍可导入旧版 JSON 备份。
- **大数据导出**：逐块生成和写出备份，避免同时在手机内存中保留完整 JSON、Base64 和压缩包副本。
- **TDEE 推算**：最近 30 天占 90% 参考，之前 90 天最多占 10%；样本不足时不显示推算值。

### 下载

- Windows 10/11：[starburst-recorder-0.24.1-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.24.1/starburst-recorder-0.24.1-setup.exe)
- Android 10 以上：[starburst-recorder-0.24.1.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.24.1/starburst-recorder-0.24.1.apk)（正式签名）

## 0.24.0 · 2026-12-05

睡眠和身体数据支持 AI 帮填，睡眠可记分期；收支与日程打卡改为多图，应用内新增 App 下载入口。

### 新增

- **睡眠 AI 帮填**：睡眠记录页写一句话或上传截图（如「昨晚 23:10 睡，7:07 起，深睡 1 小时 59 分，醒了一次」），AI 会预填就寝、起床、分期与夜醒，核对后再保存；需要已配置 AI 模型，不点保存不会写入。
- **体重与身体测量 AI 帮填**：体重页和身体测量页写一句话，AI 提取体重、围度与体脂数字预填表单；没读到的项会明确提示。
- **睡眠分期记录**：睡眠记录可分别保存深睡、浅睡、快速眼动分钟数，未填的保持空白；安卓健康数据导入也会带入分期。
- **收支与打卡多图**：收支票据和日程打卡最多 9 张图；原有单张记录自动转为多图，备份完整携带。
- **应用内下载入口**：「我的」新增「下载 App」页，首页附提示，直达最新 Android APK 与 Windows 安装包；iPhone / iPad 继续使用网页版。

### 改进

- **健康数据导入更稳**：睡眠导入改为从最近一夜起读取，样本过多不再丢掉最近记录；授权时一并申请历史数据读取；未安装 Health Connect 的机型给出提示而不是无响应；没有分期信息时留空，不冒充 0。

### 下载

- Windows 10/11：[starburst-recorder-0.24.0-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.24.0/starburst-recorder-0.24.0-setup.exe)
- Android 10 以上：[starburst-recorder-0.24.0.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.24.0/starburst-recorder-0.24.0.apk)（正式签名）

## 0.23.17 · 2026-11-29

套餐摄入卡现在也显示相当于食物库当前配方的份数，编辑套餐时可直接调整份数并同步缩放成分。

### 改进

- **按份查看与编辑套餐**：以当前套餐配方的成分克数总和作为一份；摄入卡显示记录份数，编辑份数会同比缩放成分并重算营养。套餐配方变更后，历史记录的份数按新配方重新计算。
- **清楚显示适用范围**：只对仍关联食物库且配方克数有效的套餐显示份数；手动摄入仍按克数编辑，混合餐或找不到标准配方的套餐仍按成分编辑。

### 下载

- Windows 10/11：[starburst-recorder-0.23.17-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.17/starburst-recorder-0.23.17-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.17.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.17/starburst-recorder-0.23.17.apk)（正式签名）

## 0.23.16 · 2026-11-29

摄入卡片显示食物库标准份量的对应份数，编辑时可按份数修改；同时修复 Android/Web 食物列表缩略图显示异常。

### 新增与修复

- **按份查看与编辑**：关联食物库标准份量的普通食物显示摄入份数；修改份数会同步克数和营养值。手动记录和套餐仍按克数或成分编辑。
- **恢复食物缩略图**：修复 Android/Web 食物列表缩略图灰框或消失的问题。

### 下载

- Windows 10/11：[starburst-recorder-0.23.16-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.16/starburst-recorder-0.23.16-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.16.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.16/starburst-recorder-0.23.16.apk)（正式签名）

## 0.23.15 · 2026-11-23

摄入食物库新增「常用」标签，按历史摄入频次列出常用食物和套餐，方便快速选择。

### 新增

- **常用食物与套餐**：切换「食物 / 套餐 / 常用」标签；常用项按使用次数排序，次数相同则最近使用的排在前面。
- **直接继续记录**：常用项根据未删除的摄入记录统计，不另存收藏数据；搜索与份量编辑沿用原有流程。

### 下载

- Windows 10/11：[starburst-recorder-0.23.15-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.15/starburst-recorder-0.23.15-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.15.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.15/starburst-recorder-0.23.15.apk)（正式签名）

## 0.23.14 · 2026-11-23

体重趋势恢复按真实称重记录绘制并修复区间切换；摄入卡新增当天汇总图分享，以及 AI 饮食评价和下一餐建议。

### 新增与修复

- **核对真实体重趋势**：折线和统计直接使用记录中的体重值，不平滑或剔除突变记录；详情页可切换近 7 / 30 / 90 天。
- **分享当天摄入汇总**：生成包含当日食物条目、热量与三大营养素的图片，保存在本机。
- **获得饮食建议**：按当天摄入和目标生成简短评价与下一餐建议；需配置 AI 模型并由用户主动点击。

### 下载

- Windows 10/11：[starburst-recorder-0.23.14-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.14/starburst-recorder-0.23.14-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.14.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.14/starburst-recorder-0.23.14.apk)（正式签名）

## 0.23.13 · 2026-11-23

记录摄入时顺便记支出，现在会按本次实际支出金额入账，不再随食物份数放大。

### 改进

- **按实际总额记支出**：填写金额直接作为这次收支记录的金额，不论食物或套餐份数多少都不再相乘，并按分取整。
- **金额含义更清楚**：输入框标明填写本次支出金额；留空时仍只保存摄入记录。

### 下载

- Windows 10/11：[starburst-recorder-0.23.13-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.13/starburst-recorder-0.23.13-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.13.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.13/starburst-recorder-0.23.13.apk)（正式签名）

## 0.23.12 · 2026-11-23

体重趋势按真实日期间隔绘制，今天记录与趋势总览采用一致的均值口径；7/30/90 天筛选按钮更容易在手机上点选。

### 改进

- **按真实时间看折线**：日期间隔长短会体现在横轴上，日期刻度与圆点对齐，完整历史仍可左右滑动。
- **统一今日数据口径**：当天称重同时进入当天七日均值与趋势总览；记录圆点仍显示原始体重。
- **改善区间切换**：7/30/90 天按钮扩大触控区域并支持窄屏换行。

### 下载

- Windows 10/11：[starburst-recorder-0.23.12-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.12/starburst-recorder-0.23.12-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.12.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.12/starburst-recorder-0.23.12.apk)（正式签名）

## 0.23.11 · 2026-11-23

体重趋势图现在同时显示每次称重的实际记录值和七日平滑趋势；可以横向浏览完整历史，点选日期对照记录与趋势均值。

### 改进

- **记录值与趋势线分开看**：每次称重都显示为独立数据点；七日平滑值仍显示为趋势线，并配有图例。
- **完整历史可横向浏览**：详情图按记录日期展开，长时间记录可左右滑动查看。
- **选中日期可核对数值**：点选后同时显示原始称重和七日均值；被判定为孤立突变的记录仍保留，并标明未纳入平滑计算。

### 下载

- Windows 10/11：[starburst-recorder-0.23.11-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.11/starburst-recorder-0.23.11-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.11.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.11/starburst-recorder-0.23.11.apk)（正式签名）

## 0.23.10 · 2026-11-22

助手会提示检索覆盖范围并统一套餐营养算法；食物和套餐操作卡片能查看细节、修改后再确认，悬浮助手多选也能清楚导出所选消息。

### 改进

- **完整检索与分类**：食物库支持按名称或标签查找，分页显示总数、当前页和是否还有结果；需要完整清单时可继续翻到末页。
- **营养数值一致**：食物保留库内精度，套餐使用与健康页相同的成分计算；缺失食材会标明营养合计不完整，估算和推断会明确区分。
- **写入先审阅**：食物和套餐卡片显示具体成分、份量与营养；修改卡片逐项显示原值和新值。支持编辑的待确认草稿可以直接调整。详情读取失败时可重试，加载成功前不能确认写入。
- **悬浮助手多选导出**：所选消息的导出按钮更醒目；可在弹窗选择格式、范围，以及是否包含工具轨迹和动作卡片。

### 下载

- Windows 10/11：[starburst-recorder-0.23.10-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.10/starburst-recorder-0.23.10-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.10.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.10/starburst-recorder-0.23.10.apk)（正式签名）

## 0.23.9 · 2026-11-22

遇到大额收支时，近几周趋势仍能看清日常金额；分类统计新增收入饼图。

### 这一版有什么

- **日常趋势更清楚**：大额收入或支出出现时压缩刻度，普通金额仍能辨认；点选周查看的仍是原金额。
- **收入分类图**：可在收入与支出之间切换，并分别查看饼图或进度条；占比只按所选方向计算。

### 下载

- Windows 10/11：[starburst-recorder-0.23.9-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.9/starburst-recorder-0.23.9-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.9.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.9/starburst-recorder-0.23.9.apk)（正式签名）

## 0.23.8 · 2026-11-22

食物库热量更醒目；编辑记录份量会自动重算营养，记录时图片加载期间也能继续操作。

### 改进

- **一份热量突出显示**：食物卡片按常用份量折算热量，未设置常用份量时显示每 100g；套餐卡片突出显示整份配方的热量。
- **编辑份量自动重算**：普通摄入记录改克数后，未手动调整的营养值会按原记录比例更新并计入当天热量；手动改过的字段会保留。
- **照片加载时继续交互**：记录页食物库的照片占位加载中即可点击查看，不必等图片读取完成才能操作。

### 下载

- Windows 10/11：[starburst-recorder-0.23.8-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.8/starburst-recorder-0.23.8-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.8.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.8/starburst-recorder-0.23.8.apk)（正式签名）

## 0.23.7 · 2026-11-22

修复 Android 称重提醒没有稳定排程的问题。

### 修复

- **称重提醒自动同步**：应用启动、称重日 / 时间变化，以及从系统设置返回时都会重新同步提醒；首次设置时会请求通知权限。
- **精确闹钟状态可见**：未获准精确闹钟时仍会安排提醒，并提示可能延迟；可从体重页继续打开系统授权。

### 下载

- Windows 10/11：[starburst-recorder-0.23.7-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.7/starburst-recorder-0.23.7-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.7.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.7/starburst-recorder-0.23.7.apk)（正式签名）

## 0.23.6 · 2026-11-22

修复体重趋势图未反映最近称重的问题。

### 修复

- **显示最新称重**：当天读数会参与七日趋势均值；后续称重出现前，不再只凭更早记录把最新读数从趋势图中排除。

### 下载

- Windows 10/11：[starburst-recorder-0.23.6-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.6/starburst-recorder-0.23.6-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.6.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.6/starburst-recorder-0.23.6.apk)（正式签名）

## 0.23.5 · 2026-11-22

修复 Windows 版更新后启动黑屏；应用数据仍保存在原有本机位置。

### 修复

- **Windows 启动黑屏**：安装包现在包含应用页面入口和 JavaScript 资源；更新后可正常打开，现有本地记录与 AI 配置保留在原用户资料目录。

### 下载

- Windows 10/11：[starburst-recorder-0.23.5-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.5/starburst-recorder-0.23.5-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.5.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.5/starburst-recorder-0.23.5.apk)（正式签名）

## 0.23.4 · 2026-11-22

分享记录卡片新增官网二维码，收到图片的人扫码即可查看网页版、Windows 和 Android 获取入口。

### 改进

- **分享图片增加下载入口**：记录卡片右下角的二维码会打开官网下载安装区，只包含下载页地址；弹窗里的分享二维码仍用于导入记录。

### 下载

- Windows 10/11：**此版本的 Windows 安装包会启动黑屏，请改用 v0.23.5。**[下载修复版](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.5/starburst-recorder-0.23.5-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.4.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.4/starburst-recorder-0.23.4.apk)（正式签名）

## 0.23.3 · 2026-11-21

今日体重会及时进入趋势图；趋势详情默认展示全部保留记录，可左右滑动浏览，并提供体重总览。

### 改进

- **显示当天称重**：在健康首页或趋势详情录入的当天体重会立即进入曲线；旧档案中仅保存在身体资料里的当前体重也会补到历史中。
- **浏览完整体重历史**：趋势详情默认展示全部保留记录，可切换近 7 / 30 / 90 天；曲线支持左右滑动，下面同步显示最新体重、整体变化、周均变化和平均范围。

### 下载

- Windows 10/11：[starburst-recorder-0.23.3-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.3/starburst-recorder-0.23.3-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.3.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.3/starburst-recorder-0.23.3.apk)（正式签名）
## 0.23.2 · 2026-11-21

日程支持每周、每月、每年的多日期重复，并按开始与截止日期触发桌面、Android 和已开启推送的网页提醒。

### 这一版有什么

- **多日期重复**：每周可选多个星期；每月可选 1–31 号；每年可选多个具体月日。某月不存在的日期会跳过，2 月 29 日只在闰年触发，规则从开始日期持续到截止日期。
- **提醒覆盖更多日期规则**：桌面应用保持打开时可按时通知；Android 授权后由系统排程，包含一次性日程；网页关闭后的提醒需要在设置的提醒页开启推送。
- **规则同步**：日程备份导入导出及 AI 创建、编辑日程都会保留所选日期规则。

### 下载

- Windows 10/11：[starburst-recorder-0.23.2-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.2/starburst-recorder-0.23.2-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.2.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.2/starburst-recorder-0.23.2.apk)（正式签名）

## 0.23.1 · 2026-11-21

把健康目标和健康分析收进同一个入口，在一页管理目标并查看近 30 天数据。

### 这一版有什么

- **统一健康分析入口**：健康首页将「健康分析」移到「身体测量」同一行；目标设置与近 30 天分析集中在健康分析页。
- **保留旧目标地址**：旧 `/health/goals` 书签会自动打开合并后的健康分析页。

### 下载

- Windows 10/11：[starburst-recorder-0.23.1-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.1/starburst-recorder-0.23.1-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.1.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.1/starburst-recorder-0.23.1.apk)（正式签名）

## 0.23.0 · 2026-11-21

日程打卡可修改，健康趋势口径更可靠，内置 AI 也能按需读取应用功能指南。

### 这一版有什么

- **打卡记录可修改**：可调整每日打卡的内容、照片和实际时间；重复任务只在安排生效的日期显示，历史清单更清楚。
- **健康趋势更一致**：趋势与推算排除今天，过滤有邻近数据支持的体重突变并使用 7 日滚动均值；样本不足或推算低于基础代谢保护线时不显示推算值，周趋势与区间变化使用同一口径。
- **助手了解应用功能**：新增内置应用指南，覆盖主要页面、关键规则、提醒平台差异和代码入口；助手按问题需要读取，不会因此自动读取个人记录。

### 下载

- Windows 10/11：[starburst-recorder-0.23.0-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.0/starburst-recorder-0.23.0-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.0.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.0/starburst-recorder-0.23.0.apk)（正式签名）

## 0.22.1 · 2026-11-20

首页切换更容易找到，窄屏与宽屏排版更协调，悬浮助手不再压住底部导航。

### 这一版有什么

- **切换入口更清楚**：首页与今日清单切换移到内容区左上角，选中状态明确，也支持键盘切换。
- **首屏更舒展**：调整首页与今日清单的起始位置和卡片间距；窄屏下菜单与切换入口保持分开。
- **导航不再被悬浮球遮挡**：悬浮助手会停在手机底部导航上方，自动贴边时也会保持间距。
- **空状态操作更可靠**：未配置 AI 时图片导入和 AI 整理仍可点开配置提示；没有记录时不显示无效的批量操作，搜索提示也不再提到不存在的标签。

### 下载

- Windows 10/11：[starburst-recorder-0.22.1-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.22.1/starburst-recorder-0.22.1-setup.exe)
- Android 10 以上：[starburst-recorder-0.22.1.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.22.1/starburst-recorder-0.22.1.apk)（正式签名）

## 0.22.0 · 2026-11-20

首页分为两个视图；日程、提醒权限和更新操作更清楚。

### 这一版有什么

- **首页与今日清单分开**：首页只保留品牌与四张入口卡片，今日清单单独显示；右上角菜单固定可用。
- **日程表单按类型显示日期**：一次性日程填写日期；重复任务不再要求填写开始日期，只需设置截止日期。打卡记录显示七位十六进制编号，并随备份保存。
- **提醒权限更明确**：安卓可从设置申请系统通知权限并同步本地提醒；Windows 可设置登录后隐藏启动，让桌面提醒继续运行。
- **检查更新直接进入下载流程**：发现新版本后打开更新弹窗，可以选择下载来源。
- **官网内容精简**：移除重复介绍，并把本地记录、AI 服务和网页提醒会发送的数据说清楚。

### 下载

- Windows 10/11：[starburst-recorder-0.22.0-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.22.0/starburst-recorder-0.22.0-setup.exe)
- Android 10 以上：[starburst-recorder-0.22.0.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.22.0/starburst-recorder-0.22.0.apk)（正式签名）

## 0.21.5 · 2026-11-20

当天页新建日记可直接保存并回到原日期；训练空表单会说明需要补充什么。

### 这一版有什么

- **当天日记直接保存**：从当天页新建的日记会存到所选日期并返回当天；保存弹窗和成功提示会说明结果。普通日记的「另存为」仍可自行选择日期。
- **训练提示更具体**：点选记提示添加动作、填写时长或写备注；快速有氧提示填写时长或距离。动态错误会由屏幕阅读器播报。

### 下载

- Windows 10/11：[starburst-recorder-0.21.5-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.5/starburst-recorder-0.21.5-setup.exe)
- Android 10 以上：[starburst-recorder-0.21.5.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.5/starburst-recorder-0.21.5.apk)（正式签名）

## 0.21.4 · 2026-11-20

日程卡片可直接打开打卡和历史记录；明信片完整保留照片比例，重复计划清楚显示起止日期。

### 这一版有什么

- **整张日程卡片可打卡**：点击卡片或勾选框都会打开记录窗；可查看逐日打卡历史和具体时间。
- **记录准确的打卡时间**：新打卡保存 Unix 毫秒时间戳，编辑记录不刷新原时间；旧数据缺少真实时间时会明确标出未记录。
- **重复日程显示起止范围**：表单明确标注开始日期；管理列表隐藏已过截止日的计划，截止当天仍有效。没有截止日的旧任务继续沿用原规则。
- **明信片照片不再裁切**：图片按原始比例完整展示，并按照片高度扩展明信片画布。

### 下载

- Windows 10/11：[starburst-recorder-0.21.4-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.4/starburst-recorder-0.21.4-setup.exe)
- Android 10 以上：[starburst-recorder-0.21.4.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.4/starburst-recorder-0.21.4.apk)（正式签名）

## 0.21.3 · 2026-11-19

训练时长输入现在会明确标出单位是分钟。

### 改进

- **训练时长单位明确**：快捷新增、整次训练和单个动作的时长字段均标明“分钟”；输入与保存方式不变。

### 下载

- Windows 10/11：[starburst-recorder-0.21.3-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.3/starburst-recorder-0.21.3-setup.exe)
- Android 10 以上：[starburst-recorder-0.21.3.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.3/starburst-recorder-0.21.3.apk)（正式签名）

## 0.21.2 · 2026-11-19

首页清单更紧凑，扫码和分享码导入集中到右上角菜单。

### 这一版有什么

- **今日清单默认收起**：首页先显示前三项，可展开查看剩余任务，也可随时收起。
- **分享入口更集中**：点右上角三点，可直接扫码或导入分享码。

### 下载

- Windows 10/11：[starburst-recorder-0.21.2-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.2/starburst-recorder-0.21.2-setup.exe)
- Android 10 以上：[starburst-recorder-0.21.2.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.2/starburst-recorder-0.21.2.apk)（正式签名）

## 0.21.1 · 2026-11-19

从当天页新增记录并保存后，回到原先查看的日期。

### 这一版有什么

- **当天新增后回到当天**：日记、收支、饮食、睡眠、训练和日程保存成功后都会返回原日期，新记录显示在当天时间线上。
- **取消保持原处**：关闭或取消编辑不会误触发保存后的返回。

### 下载

- Windows 10/11：[starburst-recorder-0.21.1-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.1/starburst-recorder-0.21.1-setup.exe)
- Android 10 以上：[starburst-recorder-0.21.1.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.1/starburst-recorder-0.21.1.apk)（正式签名）

## 0.21.0 · 2026-11-19

把每天完成的事汇成清单与明信片，并让训练和月度回顾也能生成可分享的卡片。

### 这一版有什么

- **重复日程设截止日期**：截止当天仍可打卡；到期后不再出现或提醒，安卓会停止重排提醒。
- **首页今日清单**：直接查看和完成当天任务，可补充文字与照片；历史日期可回看并生成每日明信片。
- **更多记录可做成明信片**：训练记录、月度回顾、日记、随记、食物、套餐、摄入和收支都可预览并保存主题卡片；月度睡眠与收支默认不放进图片，需手动勾选。
- **首页品牌区可收起**：点一次星芒图标即可隐藏品牌区，清单和功能入口仍保留；收起偏好可随设置备份。

### 下载

- Windows 10/11：[starburst-recorder-0.21.0-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.0/starburst-recorder-0.21.0-setup.exe)
- Android 10 以上：[starburst-recorder-0.21.0.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.0/starburst-recorder-0.21.0.apk)（正式签名）

## 0.20.0 · 2026-11-18

备份支持按分区选择加密，也可以单独分享 AI 模型配置。

### 这一版有什么

- **备份分区可选加密**：AI 模型密钥与其他用户数据分别选择；也可以保持明文。导入时跳过口令，未加密分区仍可恢复。加密内容忘记口令后无法恢复。
- **AI 模型仍可单独备份**：API Key 可独立选择加密；跳过口令时可继续导入其他未加密分区。
- **分享单个 AI 模型**：生成二维码、复制分享码或保存分享文件；API Key 可选择加密，接收方预览后可将配置添加到模型列表。

### 下载

- Windows 10/11：[starburst-recorder-0.20.0-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.20.0/starburst-recorder-0.20.0-setup.exe)
- Android 10 以上：[starburst-recorder-0.20.0.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.20.0/starburst-recorder-0.20.0.apk)（正式签名）

## 0.19.2 · 2026-11-15

首页加入训练入口，并调整训练记录页和表单布局。

### 这一版有什么

- **首页可直接进入训练**：训练卡片加入首页，并适配窄屏布局。
- **训练常用操作移到页首**：新增、复制、模板、批量、回收站、计划和导入更容易找到。
- **训练组表单更精简**：次数与负重保持在主区域；休息时长和 RPE 收入可展开的可选字段。

### 下载

- Windows 10/11：[starburst-recorder-0.19.2-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.2/starburst-recorder-0.19.2-setup.exe)
- Android 10 以上：[starburst-recorder-0.19.2.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.2/starburst-recorder-0.19.2.apk)（正式签名）

## 0.19.1 · 2026-11-13

健康记录新增多项身体测量和近 30 天数据摘要；睡眠时间轴扩展为 48 小时并按多项实际记录着色；训练升级为独立板块，提供动作进度、周回顾、可复用模板、目标和手动 AI 点评。

### 这一版有什么

- **睡眠时间轴覆盖 48 小时**：从前一日 00:00 显示到记录归属日后的 00:00；颜色参考睡眠时长、入睡时刻，以及用户填写的夜醒与睡眠质量。
- **身体测量支持多围度**：可按日期单独记录腰围、腹围、胸围、四肢围度、颈围和实测体脂率；与体重趋势并列查看，并提供标注为筛查参考的腰高比。
- **训练成为独立的主动模块**：可查看动作近期趋势和周训练覆盖，复用最近一次训练或保存模板；可自行设置目标，保存训练后对比同名动作历史。
- **健康数据摘要与 AI 训练点评**：查看近 30 天的记录派生指标；训练点评仅在用户手动触发时发送选定周的训练记录，不自动调用。
- **记录保持真实**：缺失的时刻、负重或目标不再显示成默认值或虚假容量；新增身体测量与训练模板随健康数据备份恢复。

### 下载

- Windows 10/11：[starburst-recorder-0.19.1-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.1/starburst-recorder-0.19.1-setup.exe)
- Android 10 以上：[starburst-recorder-0.19.1.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.1/starburst-recorder-0.19.1.apk)（正式签名）

## 0.19.0 · 2026-11-13

增加腰围记录与趋势、AI 健康报告预览，并改进训练入口和一餐多项摄入记录。

### 这一版有什么

- **记录腰围并查看趋势**：腰围按日期单独保存，纳入健康数据备份与恢复。
- **训练入口独立**：训练从健康页移至独立入口；未设置周目标或缺少有效负重数据时，不显示虚假的进度与容量。
- **摄入记录更清楚**：一次添加的多种食物合并为一餐，仍保留每项食物的克数和营养快照；未填写时刻保持为空。
- **AI 健康报告可预览**：日报和周报可选择日期，生成后可先查看数据预览再编辑。

### 下载

- Windows 10/11：[`starburst-recorder-0.19.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.0/starburst-recorder-0.19.0-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.19.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.0/starburst-recorder-0.19.0.apk)（约 62 MB，正式签名）

## 0.18.2 · 2026-11-13

手动检查更新现在会重新读取发布信息，并替换旧结果。

### 这一版有什么

- **检查更新会刷新结果**：即使启动时已经发现更新，手动检查也会重新请求发布源；没有新版时会清掉过期的更新提示。

### 下载

- Windows 10/11：[`starburst-recorder-0.18.2-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.18.2/starburst-recorder-0.18.2-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.18.2.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.18.2/starburst-recorder-0.18.2.apk)（约 62 MB，正式签名）

## 0.18.1 · 2026-11-13

摄入进度条按三大营养素克数占比分色；没有照片时隐藏空缩略图。

### 这一版有什么

- **摄入进度条按克数占比分色**：总条长仍表示摄入热量，颜色段分别表示蛋白质、碳水和脂肪的克数比例。
- **无照片时不显示空缩略图**：食物与套餐没有照片时，列表不再预留空白图片位置。

### 下载

- Windows 10/11：[`starburst-recorder-0.18.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.18.1/starburst-recorder-0.18.1-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.18.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.18.1/starburst-recorder-0.18.1.apk)（约 62 MB，正式签名）

## 0.18.0 · 2026-11-13

助手跨会话继续运行，改动可先核对；收支和健康记录也更清楚。

### 这一版有什么

- **助手可以按会话排队并在切换页面后继续回答**：每个会话最多排队 10 条；动作卡片列出原值和修改后内容，执行前可再次编辑。关闭应用或刷新网页后，运行中的请求不会恢复。
- **长对话更好控制上下文**：按模型上下文窗口裁剪较早消息，优先保留最近对话。
- **摄入记录支持按份数填写**：已设置常用份量的食物可直接输入份数；联动收支按份数乘单份价格计算。营养素图表按三大营养素供能占比显示。
- **睡眠时间轴按起床日期对齐**：跨午夜的睡眠落在正确日期，并用个人目标和已记录指标提供颜色提示。
- **收支图表更容易比较**：横轴日期更简洁，极端金额较大时压缩纵轴；记账表单在小屏上可独立滚动。

### 下载

- Windows 10/11：[`starburst-recorder-0.18.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.18.0/starburst-recorder-0.18.0-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.18.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.18.0/starburst-recorder-0.18.0.apk)（约 62 MB，正式签名）

## 0.17.4 · 2026-11-11

日历 AI 回顾修正、AI 模型独立备份与收支趋势图

### 这一版有什么

- **日历 AI 回顾覆盖完整月份和年份**：修正月末、年末比较范围，并按有摄入记录的天数计算年度日均热量。
- **AI 模型成为独立备份分区**：模型配置可分别导出或恢复；旧备份自动迁移，口令只在选择含密钥的模型分区时询问。
- **收支周/月趋势改为双折线图**：收入与支出在同一时间轴上更容易对照。
- **官网增加网页版直达和手机导航菜单**：首屏仍保留下载安装入口。

### 下载

- Windows 10/11：[`starburst-recorder-0.17.4-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.4/starburst-recorder-0.17.4-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.17.4.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.4/starburst-recorder-0.17.4.apk)（约 62 MB，正式签名）

## 0.17.3 · 2026-11-11

食物库编辑可选择是否同步更新历史摄入

### 这一版有什么

- **食物库编辑先选同步范围**：可以只改食物库，也可以同步更新引用该食物的历史摄入；套餐摄入会按原克数重算对应成分和营养合计。

### 下载

- Windows 10/11：[`starburst-recorder-0.17.3-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.3/starburst-recorder-0.17.3-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.17.3.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.3/starburst-recorder-0.17.3.apk)（约 62 MB，正式签名）

## 0.17.2 · 2026-11-11

收支、摄入与食物库无图记录的占位缩略图

### 这一版有什么

- **列表缩略图排版更整齐**：收支记录、摄入历史、食物和套餐在没有可用照片时显示对应的手绘插画；真实照片仍按需加载和预览。

### 下载

- Windows 10/11：[`starburst-recorder-0.17.2-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.2/starburst-recorder-0.17.2-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.17.2.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.2/starburst-recorder-0.17.2.apk)（约 62 MB，正式签名）

## 0.17.1 · 2026-11-09

图片较多时的列表加载优化

### 这一版有什么

- **食物库与摄入挑选更好找**：食物库支持按名称搜索和标签筛选；摄入食物与套餐选择支持按名称或添加时间排序、切换正反序。列表分批显示，照片按需读取。
- **日记、随记和收支浏览更轻**：切换日期、打开归档、搜索、周/月回顾时先读摘要；图片只在需要显示或打开时读取。
- **助手与批量操作减少整库读图**：AI 回顾、引用、确认写入、睡眠批量列表和记录导入只查所需摘要或记录；明确查看旧照片与完整备份仍保留原图。

### 下载

- Windows 10/11：[`starburst-recorder-0.17.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.1/starburst-recorder-0.17.1-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.17.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.1/starburst-recorder-0.17.1.apk)（约 62 MB，正式签名）

## 0.17.0 · 2026-11-06

反馈跟进、食物排序与收支图表切换

### 这一版有什么

- **反馈可以跟进了**：提交后能查看本机反馈历史、处理状态和开发者回复；每台安装每 7 天最多提交 3 条。清除浏览器数据或重装后，旧安装的反馈历史无法恢复。
- **管理后台新增反馈工作区**：按公告、订阅者、用户反馈分区查看；可更新反馈状态并填写用户能在应用里看到的回复。旧版反馈因没有安装标识仍可查看，但不能回复。
- **食物库和摄入选择支持排序**：可按名称或添加时间排序，并切换升序、降序。
- **支出分类图表可切换**：可在饼图和原有进度条之间切换查看分类占比。
- **邮件配置状态更清楚**：管理后台会列出缺失的配置项名称，不会暴露密钥值。

### 下载

- Windows 10/11：[`starburst-recorder-0.17.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.0/starburst-recorder-0.17.0-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.17.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.0/starburst-recorder-0.17.0.apk)（约 62 MB，正式签名）

## 0.16.1 · 2026-11-05

AI 写的内容标清来路，图片存法可以按模块分开选

### 这一版有什么

- **AI 写的东西边上多了一行小字**：所有 AI 入口共用一份口径，说明内容由 AI 生成、可能有误。健康估算提醒「不能代替医生或营养师」，识图提醒「对照原图核对」，助手提醒「会按你的要求改动记录」，模型设置页则提醒对话与图片会发给你配置的服务商。
- **图片怎么存可以按模块分开选**：设置里先选全体，再给日记、健康、经济各自选「跟随全体 / 压缩 / 原图」。想让日记留原图、票据继续压缩，现在不用二选一。
- **原图模式不再裁剪**：给健康或经济选了原图后，照片按原样保存，不再裁成正方形，票据边角不会被切掉。
- **分模块设置跟着备份走**：三个新键已进备份白名单，换设备恢复时不用重选。

### 下载

- Windows 10/11：[`starburst-recorder-0.16.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.16.1/starburst-recorder-0.16.1-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.16.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.16.1/starburst-recorder-0.16.1.apk)（约 62 MB，正式签名）

## 0.16.0 · 2026-11-04

长辈关怀首页收缩信息密度，记录入口与分享体验同步改进

### 这一版有什么

- **长辈关怀首页更简洁**：日记、健康、收支和日历成为四个大入口；字体缩放可以独立于其他关怀功能开启。
- **记录入口支持顺序切换**：点“记录”可在日记、健康、收支与日历间切换；收支页会先收起展开的子菜单。
- **分享码和记录卡片更易读**：二维码留白加大，图片识码失败时会按原图分辨率重试；分享卡片显示日期并更清楚地排版正文。
- **加载状态更准确**：回顾和日程数据尚未载入时显示占位，不再短暂误报为空。
- **操作反馈更细致**：按钮、开关和勾选状态增加轻量反馈，并遵循系统或应用的减少动态效果设置。

### 下载

- Windows 10/11：[`starburst-recorder-0.16.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.16.0/starburst-recorder-0.16.0-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.16.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.16.0/starburst-recorder-0.16.0.apk)（约 62 MB，正式签名）

## 0.15.1 · 2026-11-04

公告支持确认回执，关闭后可在下次启动继续提醒

### 这一版有什么

- **确认收到公告**：点“确认收到”后，本机会记住这条公告；同一设备之后启动不再重复弹出。
- **关闭只暂缓**：关闭、按 Esc 或点遮罩都不会确认公告；下次启动会继续提醒，紧急公告仍优先显示。
- **回执留在本机**：确认状态不上传也不进入备份；换设备后未确认的公告会再次提醒。

### 下载

- Windows 10/11：[`starburst-recorder-0.15.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.15.1/starburst-recorder-0.15.1-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.15.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.15.1/starburst-recorder-0.15.1.apk)（约 62 MB，正式签名）

## 0.15.0 · 2026-11-04

助手回复实时显示，公告提醒与跨平台官方频道请求修复

### 这一版有什么

- **助手回复逐步显示**：模型生成时即可看到回复内容；需要时可以停止当前回复。
- **公告在启动时提醒**：应用会弹出尚未查看的公告；公告列表能区分加载失败和确实没有公告，并提供重试。
- **公告、订阅登记与反馈通道修复**：网页、Windows 和 Android 统一经官方频道入口请求，减少跨域与移动网络导致的失败。订阅邮件投递尚未启用，当前不会发送订阅邮件。

### 下载

- Windows 10/11：[`starburst-recorder-0.15.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.15.0/starburst-recorder-0.15.0-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.15.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.15.0/starburst-recorder-0.15.0.apk)（约 62 MB，正式签名）

## 0.14.1 · 2026-11-04

健康趋势估算与常用操作体验改进

### 这一版有什么

- **体重趋势估算更稳**：按当前 30/90 天窗口，用多次称重的回归趋势结合有记录日的摄入均值；样本不足时明确提示，并显示摄入天数和称重次数。
- **图片识别入口更清楚**：日记编辑器把“图片日记识别”放到工具菜单，“添加图片”保留在插入菜单。
- **下拉菜单支持键盘操作**：可用方向键、Home/End 和 Esc 浏览及关闭菜单。
- **AI 语气与训练筛选更易识别**：语气选项显示当前选择状态，训练动作的类型和部位筛选有明确的无障碍名称。

### 下载

- Windows 10/11：[`starburst-recorder-0.14.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.14.1/starburst-recorder-0.14.1-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.14.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.14.1/starburst-recorder-0.14.1.apk)（约 62 MB，正式签名）

## 0.14.0 · 2026-11-03

官方公告、邮箱订阅与反馈通道，安卓与 Windows 用户也能收到要紧消息

### 这一版有什么

- **应用里有公告了**：顶部横幅 + 「我的 → 公告」列表，官方发的东西都能在这看到。紧急公告用红色标出来，点标题展开正文
- **紧急公告会反复提醒**：像「请把之前用过的 API Key 删掉」这种需要动手处理的事，看过也会再提醒，直到你处理完。不处理就容易被划过去
- **邮箱订阅官方频道**：设置页填一个邮箱，重要公告就发到信箱，随时能退订。退订即从服务端删掉，不是打个标记
- **能直接给官方反馈**：设置页写一段话提交，问题、建议、用着别扭的地方都能说。不用注册，不用工单号
- **三个平台都收得到**：网页版、网页版装到主屏幕、安卓、Windows 安装包，用的是同一套接口。**网页版的提醒推送只有浏览器有，所以公告走的是另一条线**——不靠推送，安卓与 Windows 用户一样能收到
- **更多记录可以扫码分享**：日记、随记、摄入和单笔收支都能分享；二维码可保存成图片，也能从相册图片识别。主页新增统一扫码入口，导入前先预览确认
- **设置里可以清空所有数据**：一次删除日记、随记、健康、训练、日程、收支、助手对话及模型/API Key、记忆、技能等偏好；确认框会列明范围，本机密钥文件与缓存不动
- **斜杠菜单直接选技能**：输入 `/` 搜索已启用的 Skills，选中后继续写任务，不再列出没有执行能力的快捷指令
- **网页版导出更稳**：普通浏览器直接触发下载，避免异步等待后被浏览器拦截；无法读取的助手图片会在本地提示，已知不支持看图的模型会说明原因

### 下载

- Windows 10/11：[`starburst-recorder-0.14.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.14.0/starburst-recorder-0.14.0-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.14.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.14.0/starburst-recorder-0.14.0.apk)（约 62 MB，正式签名）

## 0.13.1 · 2026-11-03

助手卡片确认前就能改，一批记录一轮记完，备份里的密钥可加口令加密

### 这一版有什么

- **卡片确认前就能改**：名称、克数、热量、金额、体重、就寝与起床时间、正文都能在待确认卡片上直接改；数字必须大于 0，必填项不能空。说错一个数不必先写进库、再让模型改一轮
- **一次说一批，一轮就记完**：一顿饭的几样食物、一次记账的几笔、一次训练的几个动作会在同一轮全部给出卡片，上限从 3 张提到 8 张，不再把剩下的留到下一轮
- **没生成的卡片会说明原因**：参数不成立或超过上限被推迟时，回答正文直接写明是哪一张、为什么没生成；「下面有 N 张待确认卡片」由界面自己数，不再只靠模型那句「卡片来了」
- **悬浮助手面板更紧凑**：消息操作换成图标，计划模式与深度思考并成一排芯片，「清空 / 导出」收进「⋯」，上下文用量收成一条细线，面板高度上限从 75% 提到 88%；打开时焦点锁在面板里，点面板里的链接换页会自动收起，暗区滑动不再带着背后页面滚
- **周视图和月历用同一套颜色**：日记暖橙、健康青绿、经济蓝；卡片底色按三块条数混色、记录越多越深，条数标签换成带色点的胶囊，和月历图例对得上
- **经济页的「当天记录」进一天一页**：日视图与列表里的入口都指向一天一页，日记、随记、摄入、睡眠、训练、收支与日程一次看齐
- **备份里的 AI 密钥可以加密**：导出时若检测到密钥会先问口令。加了口令只把 `apiKey` 用 AES-GCM 加密写进文件，日记、体重、收支这些不可再生的数据仍为明文；不留口令即明文导出。导入时仅对加密密钥问口令，口令不对只丢密钥，其余照常导入
- **备份多久没导一眼看到**：导出成功即记下时间，设置页写「上次导出：某天」，超过 14 天转警示色。保存对话框里取消不算导出过
- **网页版能装到桌面了**：加了图标与 manifest，iPhone / iPad 从 Safari 分享即可「添加到主屏幕」，独立窗口打开、离线可用
- **网页版关掉也能收到提醒**：开启后到点的称重、训练、日程提醒照常弹出。服务器只拿到「几点、哪一类」，拿不到你的具体安排

### 重要提醒

**0.13.1 之前导出的备份文件里，模型名称和 API Key 都是明文。** 若你曾将这类旧备份保存到云端、邮件或发给他人，请到模型服务后台撤销之前使用过的 API Key，再重新生成并填写新的。

### 下载

- Windows 10/11：[`starburst-recorder-0.13.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.13.1/starburst-recorder-0.13.1-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.13.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.13.1/starburst-recorder-0.13.1.apk)（约 62 MB，正式签名）

## 0.13.0 · 2026-11-03

助手对话能改、能分叉、能带走，生成过程也由你控制

### 这一版有什么

- **每条回答都能动手了**：复制、重新生成、删除这条及之后。重新生成会把旧回答留成上一版，用「版本 1/2」左右翻回去比较
- **改一句话就另起一支**：编辑发过的用户消息，保存后从那里分叉出一条新会话，原对话一个字不动；同一组分支在会话列表里直接切换
- **多选与导出**：消息可多选、全选，批量复制、导出或删除；导出支持 Markdown、TXT、JSON 与长图，可选带不带工具轨迹和动作卡片，安卓会弹系统选择器
- **回答按 Markdown 渲染**：标题、列表、代码块、引用、表格与链接都能正常显示；不用 innerHTML，链接只放行 http(s) 与 mailto
- **能停、能插话、能排队**：生成中可以随时停止，停止不会留下半截回答；回复过程中补一句要求，会在下一步带上；连着发几条会排队逐条发送
- **计划模式**：先给 2–5 步计划，不动手也不弹确认卡；确认后关掉计划模式再执行。开关状态跟着偏好设置一起备份
- **@ 引用记录**：输入框里引用今天 / 昨天 / 最近 7 天，或日记、随记、收支、食物、套餐，把话说准
- **/ 快捷指令**：输入 / 唤出常用问法，直接填进输入框
- **撤销本轮写入**：一条回答里已完成的动作可以一键撤回，没撤掉的会说明是哪几条
- **日期栏不再截断日期**：按这一栏的实际宽度决定相对日与星期要不要让位；字号放大时阈值跟着放大，日期始终完整
- **触控与对齐**：助手卡片的取消 / 撤销、选项与消息操作补到 44px 触控高度；日程页标题栏按钮统一右对齐

### 下载

- Windows 10/11：[`starburst-recorder-0.13.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.13.0/starburst-recorder-0.13.0-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.13.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.13.0/starburst-recorder-0.13.0.apk)（约 62 MB，正式签名）

## 0.12.1 · 2026-11-02

备份把设置也带走了，返回改成走回原路

### 这一版有什么

- **助手能看到卡片的处理结果了**：确认、拒绝、撤销或写入失败都会在下一轮告诉模型；被拒绝的不会反复提，失败的会说明原因再等你决定
- **备份覆盖到「偏好设置」了**：外观、语言、关怀模式、助手的长期记忆与技能、AI 模型、图片存法、天气地点、更新通道都能跟着备份走；文件里含接口密钥时会明确提示别外发
- **AI 对话可以备份了**：整库备份新增「AI 对话」分区，可单独勾选导出；导入时按会话 id 融合，替换则整组恢复；空会话不会写进备份
- **全部记录有了筛子**：全部 / 日记 / 随记三档各自带条数，筛子和页码记在地址里，从这儿点开一条再返回还在原来的位置；页头直接进回收站，只有一页时不再摆翻页条
- **返回改成了真的栈**：先回上一页，从搜索、日历、列表进来的都回自己来的地方，退无可退才回父级；带未保存改动的离开确认也不再往历史里多堆一条
- **健康页的锻炼卡不再两个按钮去同一处**：「记一次」就地开表单，「查看记录」才进训练页
- **回顾板块统一四种报告**：日报、周报、月报、年报都收进「回顾」，周视图不再单独放周报入口
- **报告按更细的多维口径生成**：结论、和上期比、三条线、蛋白来源、供能比、餐次与进食窗、热量来源、训练恢复、体重与身体信号、周内或逐月模式、风险点与下一步；没有运动消耗或钠、加工标注的素材就不猜
- **几处界面修正**：月历跨月格显示日期，不再出现空白可点格；删除卡片的标题与权限层共用同一份名单

### 下载

- Windows 10/11：[`starburst-recorder-0.12.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.12.1/starburst-recorder-0.12.1-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.12.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.12.1/starburst-recorder-0.12.1.apk)（约 62 MB，正式签名）

## 0.12.0 · 2026-11-02

AI 助手从查记录变成改记录

### 这一版有什么

- **AI 助手能动手了**：能查十四类记录、读图表和旧照片，也能新增、修改、删除日程、日记、随记、收支、饮食、睡眠、训练、体重与身体档案；每次写入先给预览卡片，删除始终要确认，完成的写入可以撤销
- **自动保存只留给新增**：编辑权限里的「新增自动保存」改成白名单，只有纯新增动作免确认；修改与删除不会再被一句话直接覆盖
- **AI 估营养可以带参考图**：食物与套餐的 AI 对话最多附三张照片（营养成分表或实物），只有最后一条用户消息带图
- **套餐有了自己的封面**：可上传或拍一张封面，没设时仍回退到第一个有照片的成分；分享码与备份都会带上
- **日记与随记的全部记录**：新增总列表，每页 20 条、日期倒序；日记直接进编辑，随记定位到当天
- **日历与周视图可以滑**：月视图左右滑换月，周视图左右滑换周，和翻页按钮使用同一套日期逻辑
- **推算 TDEE 不看今天**：排除尚未结束的当天称重与摄入，健康页和趋势页同一口径
- **悬浮球可以换成自己的图**：设置里选图并压缩，球上实时预览，随时恢复默认；半藏时至少留 44px
- **搜索与账本**：全局搜索覆盖十类记录，标签可精确匹配；经济页可批量多选、滑动翻时段、撤销删除，收支用红绿区分
- **稳定性与安全**：桌面 AI 请求与更新下载加了超时和路径守卫；回收站彻底删除后列表立即刷新；日程与训练的备份分区拆得更细

### 下载

- Windows 10/11：[`starburst-recorder-0.12.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.12.0/starburst-recorder-0.12.0-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.12.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.12.0/starburst-recorder-0.12.0.apk)（约 62 MB，正式签名）

## 0.11.1 · 2026-11-02

账本按日 / 月 / 年三种视角看，体重曲线能点出读数

### 这一版有什么

- **经济页三种视角**：日 / 月 / 年随时切换，翻页按当前视角走一天、一月或一年；切视角会保留正在看的日子
- **年视图看全年**：十二个月的收支与结余排在一张卡上，点某个月就回到那个月的流水
- **体重趋势能点能读**：点圆点浮出「日期 · 体重」，下面的当天内容跟着切换；首页小卡点哪个点，就带着那一天进趋势页
- **图表补齐读数**：详情页画出最高 / 中间 / 最低参考线，点数少时标出每个点的体重、密集时标最高最低，首中尾日期摊开显示
- **小屏不再缩字**：图上的数字改用固定字号覆盖层，手机窄屏也能看清

### 下载

- Windows 10/11：[`starburst-recorder-0.11.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.11.1/starburst-recorder-0.11.1-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.11.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.11.1/starburst-recorder-0.11.1.apk)（约 62 MB，正式签名）

## 0.11.0 · 2026-11-02

日历、日程与回顾上线，一天一页串起所有记录

### 这一版有什么

- **日历总览**：月历用日记、健康、收支三色混出深浅，图例可切换只看某一块；有日程的日子在格子底部点一个小标记
- **一天一页**：从日历点进某一天，日记、随记、饮食、睡眠、训练、收支与日程按时间排成一条时间轴，每条都能回到原页面；日期栏支持左右滑动换天
- **日程与定期任务**：一次性 / 每天 / 每周三种重复，可设时刻与到点提醒；桌面弹系统通知，安卓预排本地通知，一次性日程只排未来 30 天，不占通知位
- **回收站**：删掉的日程先进回收站，能恢复，也能单条或整体彻底删除
- **周视图**：一周七天摊在一列，逐日显示安排、完成状态、记录条数与支出，可直接在某天新增日程
- **月度回顾**：记录天数、文字条数、收支、平均睡眠、训练、饮食与称重统计，配一张每日记录小格；定期任务给出完成率与连续天数
- **AI 周报 / 月报**：把本周或本月记录交给自己的模型生成回顾草稿，可编辑、复制或存成今天的日记；未配置模型时给出设置入口
- 搜索与标签：日记、随记与流水支持标签，搜索结果可按类型分组筛选

### 下载

- Windows 10/11：[`starburst-recorder-0.11.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.11.0/starburst-recorder-0.11.0-setup.exe)（约 96 MB）
- Android 10 以上：[`starburst-recorder-0.11.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.11.0/starburst-recorder-0.11.0.apk)（约 62 MB，正式签名）

## 0.10.4 · 2026-11-01

分享二维码修好，批量栏与睡眠条一并归位

### 这一版有什么

- **分享二维码能出来了**：分享码压缩时先写后读会把压缩流卡死，弹窗一直停在空白二维码；改为先接读端再写入，二维码正常显示，扫码收下的解压也同样修好
- **食物、套餐行尾新增常驻分享按钮**：不必再从「⋯」菜单里找二维码入口
- **批量操作栏不再消失**：工具条挂到页面根节点，不再被内容区堆叠上下文或安卓底部导航压住；所有批量页面一并生效
- **睡眠条改为前后各 24 小时**：白天补觉与跨天睡眠不再被截断，0 点仍居中
- **二级按钮补齐图标**：版本页 emoji 换成统一图标，批量栏、行菜单与健康 / 训练 / 设置 / 财务的主操作都补上语义图标

### 下载

- Windows 10/11：[`starburst-recorder-0.10.4-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.4/starburst-recorder-0.10.4-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.10.4.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.4/starburst-recorder-0.10.4.apk)（约 61 MB，正式签名）

## 0.10.3 · 2026-11-01

更新不再重复下载同一个安装包

### 这一版有什么

- **更新安装包不再重复下载**：下载完安装包后不小心关掉安装界面，再点更新会先看本地有没有已经下好的完整安装包，有就直接打开；桌面和安卓都适用
- 下载改为先写临时文件、完成后再改名，下载中断留下的半截文件不会被当成完整安装包

### 下载

- Windows 10/11：[`starburst-recorder-0.10.3-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.3/starburst-recorder-0.10.3-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.10.3.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.3/starburst-recorder-0.10.3.apk)（约 61 MB，正式签名）

## 0.10.2 · 2026-11-01

高对比开关在所有主题下都生效

### 这一版有什么

- **长辈关怀的「高对比」修好**：此前只有默认深色主题下会生效，切到浅色、纸色、雾色等显式主题后开关完全没有效果；现在所有主题下都会把次要文字与分隔线压得更清楚

### 下载

- Windows 10/11：[`starburst-recorder-0.10.2-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.2/starburst-recorder-0.10.2-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.10.2.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.2/starburst-recorder-0.10.2.apk)（约 61 MB，正式签名）

## 0.10.1 · 2026-11-01

食物与套餐可以扫码分享

### 这一版有什么

- **食物与套餐分享**：食物库行菜单新增「分享」，生成一张二维码，对方扫码即可收下；照片放不进二维码，完整配置可以复制分享码或存成 `.starburst-share` 文件，接收方导入时照片原样带过去
- **「收下分享」入口**：食物库右上角可扫码或粘贴分享码，导入前先预览内容；同名食物自动复用，同名套餐自动加序号
- **分享协议可扩展**：数据带 `kind` 字段，之后加随记预设、训练计划这类分享只需补一条适配器
- **动作按钮配图标**：新建、导入、导出、删除、编辑、扫描、分享等按钮都加了语义图标

### 下载

- Windows 10/11：[`starburst-recorder-0.10.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.1/starburst-recorder-0.10.1-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.10.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.1/starburst-recorder-0.10.1.apk)（约 61 MB，正式签名）

## 0.10.0 · 2026-11-01

训练板块落地，经济补成一整套

### 这一版有什么

- **训练板块**：力量、有氧、拉伸、球类四类记录，动作库按肌群分类；可以「复制上次」、按周排训练计划并在到点提醒；健康首页显示当天的容量与本周进度，训练页有回收站，支持单条导出与记录级导入
- **助手能管训练**：新增查统计、记一次、改、删四个工具，一句话就能让它把训练记下来
- **经济补成一整套**：每笔可带票据照片，时刻精确到秒；一句话让 AI 拆成收支；记饮食时可以顺带记一笔餐饮支出；支持单条 JSON 导出、记录级导入与本月挑选导出；新增回收站；导入备份时经济冲突会逐条列出，不再静默覆盖
- **食物照片估成分修好**：热量、蛋白质、碳水、脂肪都会有值，不再只给热量；AI 直接估算，不再反复追问，并会自己判断该存成食物还是套餐
- **健康首页补训练提醒**：计划提醒与断档提醒在健康首页也会检查，不用先打开训练页

### 下载

- Windows 10/11：[`starburst-recorder-0.10.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.0/starburst-recorder-0.10.0-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.10.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.0/starburst-recorder-0.10.0.apk)（约 21 MB，正式签名）

## 0.9.1 · 2026-11-01

助手面板重排，推荐问贴合当天状态

### 这一版有什么

- **助手面板重新排版**：新建对话改成圆形主色钮，对话记录改成「文字 + 计数徽标」，推荐问收成一条整行可展开的窄栏，深度思考换成带圆点的开关，附件是圆形图标钮；一屏里不再全是同一种浅色胶囊
- **推荐问按实际情况生成**：展开「AI 帮你想接下来说什么」时，会把今天的摄入与蛋白、昨夜睡眠时长与评分、最近 7 天的日记与随记条数、收支合计、身体档案与最近称重压成几句一起发给模型，让它给贴着你当天状态的三条；提示词明确要求不许编造没有的数字
- **对话记录更好管**：可以重命名，留空回到自动命名；每行显示消息数与最近使用时间；删除改成两步确认，误点不会直接丢对话；弹窗头部只留一个关闭按钮
- **重试改成下划线文字**，不再和一个按钮长得一样；长期记忆与技能的入口收成弱化的「文字 · 文字」

## 0.9.0 · 2026-11-01

助手支持多段对话与附件，开始显示上下文用量

### 这一版有什么

- **助手支持多段对话**：新建、切换、删除会话，每段各自保留上下文；旧的单段对话自动迁移成第一段
- **图片与文本附件**：一条消息最多 3 个，图片先压到 1280 长边，文本文件截前 6000 字一起发
- **推荐问**：每次答完按话题挑三条可点的追问，不额外消耗 token
- **运行中提示**：「正在处理 · N 秒」「正在查 {工具}」，并显示查了几次与用时
- **上下文与 token**：解析服务商真实 usage，显示上下文占用百分比、本轮 token 与压缩条数
- **查询收敛**：单轮轮数 6、真实查询上限 10、同参数复用结果，提示词要求一次拿全
- **经济页两张图**：本月支出分类占比、近半年收支趋势
- **安卓健康导入（实验）**：从 Health Connect 只读导入体重与睡眠，已有日子跳过
- **五处文案纠偏**：悬浮球说明改成「一直显示」，删掉「助手还没接入」等旧说法

### 下载

- Windows 10/11：[`starburst-recorder-0.9.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.9.0/starburst-recorder-0.9.0-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.9.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.9.0/starburst-recorder-0.9.0.apk)（约 16 MB，正式签名）

## 0.8.1 · 2026-11-01

助手能改也能删，编辑权限分三档

### 这一版有什么

- **白日小憩也能记了**：一天可以记多次小憩，开始和结束时刻各记一条；小憩不混进夜间睡眠时长，睡眠页能单独看到
- **助手能改也能删**：日记、随记、收支都能让助手改；收支、随记、摄入、睡眠能删。删除一律先确认，删掉的进回收站，还能撤销
- **三档编辑权限**：只读 / 改前确认 / 直接改；「直接改」下新增和修改立刻保存，删除仍然要确认
- **对话界面更像 Claude Code**：查了哪些记录、结果摘要与耗时都能展开看，过程和结论分开
- **技能与选择题**：助手可以给你出选择题；设置里能装官网发布的技能，官网新增技能下载页
- **深度思考开关**：设置页与对话输入框上方都能开，支持的厂商会带上推理参数

### 下载

- Windows 10/11：[`starburst-recorder-0.8.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.8.1/starburst-recorder-0.8.1-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.8.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.8.1/starburst-recorder-0.8.1.apk)（约 16 MB，正式签名）

## 0.8.0 · 2026-11-01

AI 助手正式上手，收支模块开始记账

### 这一版有什么

- **AI 助手能动手**：记账、写随记或日记、记睡眠、称重、记摄入都能交给助手起草；写操作先给预览，确认后才落库，刚写完可撤销
- **长期记忆与对话保存**：偏好、目标、习惯、事实在「助手 → 长期记忆」里维护；悬浮球与整页助手共用一段会话
- **收支模块可用**：记一笔、分类、改删、按天汇总与本月结余；月栏显示本月/上月与起止日期
- **日期栏统一**：日记、健康、收支的日期控件收进圆角矩形
- **正式版/测试版通道**：「我的 → 版本」可切换；测试版只在 GitHub 发布

### 下载

- Windows 10/11：[`starburst-recorder-0.8.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.8.0/starburst-recorder-0.8.0-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.8.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.8.0/starburst-recorder-0.8.0.apk)（约 16 MB，正式签名）

## 0.7.0 · 2026-10-31

体重趋势独立成页，健康指标补到区间口径

### 这一版有什么

- **体重趋势独立成页**：健康首页的折线图点进去就是趋势页，支持近 7 / 30 / 90 天切换，点曲线上的圆点或下方记录即可选中某一天
- **更多健康指标**：区间日均摄入、日均睡眠、蛋白达标天数、推算 TDEE；选中那天显示能量差、蛋白达成、与理想睡眠的差，以及 BMI
- **摄入编辑二选一**：编辑时先选「单独编辑这一项」或「同步编辑食物库」；同步会把改后的数值折算回每 100g 写回食物库
- **套餐缩略图**：套餐表单显示封面与成分小图；「记一笔摄入」的已选列表单独铺一层底色，和上方入口区分开
- **按钮统一**：增加一份食物、通过一句话两个入口改成与「确认」一致的实心主按钮

### 下载

- Windows 10/11：[`starburst-recorder-0.7.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.7.0/starburst-recorder-0.7.0-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.7.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.7.0/starburst-recorder-0.7.0.apk)（约 16 MB，正式签名）

## 0.6.3 · 2026-10-31

套餐能点开看详情，也能复制一份

### 这一版有什么

- **套餐可以点开看详情**：成分、克数、热量与蛋白合计，以及被删除的缺失成分都会列出来
- **套餐支持复制**：菜单里复制一份，成分和克数原样带过来，名称自动加「副本」
- **套餐和单项食物操作对齐**：详情、编辑、复制、删除都能在同一个菜单里找到

### 下载

- Windows 10/11：[`starburst-recorder-0.6.3-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.3/starburst-recorder-0.6.3-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.6.3.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.3/starburst-recorder-0.6.3.apk)（约 16 MB，正式签名）

## 0.6.2 · 2026-10-31

摄入记录可以重新编辑

### 这一版有什么

- **摄入记录可以重新编辑**：列表行点 ✎ 或从详情进入编辑，普通食物可改名称、时间、份量和四项营养值；套餐按成分克数等比重算营养与合计
- **左右滑动换天加了动画**：五个日期页换天时按方向轻轻滑入；长辈关怀的减少动效和系统减少动效都会自动关闭
- **健康子页更好退**：摄入、睡眠、体重三个页面的返回按钮移到左侧；经济模块的记账数据底座已经铺好，月账本界面会在后续版本出现

### 下载

- Windows 10/11：[`starburst-recorder-0.6.2-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.2/starburst-recorder-0.6.2-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.6.2.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.2/starburst-recorder-0.6.2.apk)（约 16 MB，正式签名）

## 0.6.1 · 2026-10-31

整页左右滑动换天，夜醒记到具体时刻

### 这一版有什么

- **整页左右滑动换天**：日记、健康首页、摄入、体重、睡眠页都能左滑下一天、右滑前一天；输入框和横向滚动区域里不会误触
- **夜醒记录精确到时间**：每次醒来记下时间和持续分钟，次数与累计醒来时长自动汇总；旧记录仍按原来的次数和分钟显示，补上时间后才替换
- **新字段跟着备份走**：夜醒时间会一起导出、导入并参与冲突对比，旧备份照常能读

### 下载

- Windows 10/11：[`starburst-recorder-0.6.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.1/starburst-recorder-0.6.1-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.6.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.1/starburst-recorder-0.6.1.apk)（约 16 MB，正式签名）

## 0.6.0 · 2026-10-31

日记随记能手绘插图，食物库可挑选导出

### 这一版有什么

- **日记和随记能手绘插图了**：插图来源多一个「自己画」，画笔、橡皮、颜色、粗细、撤销、清空都有，画完直接作为图片插进记录
- **食物库能挑选导出和导入了**：记录级导出多出「食物库」一类，勾选后和日记、随记、健康记录混在一份文件里；导入同样认这份文件，照片跟着 JSON 一起走，可读格式里会提示照片只在 JSON 中
- **食物照片处理更省内存**：压缩完主动断开原图位图、回收画布，低内存手机保存时不容易被系统杀掉

### 下载

- Windows 10/11：[`starburst-recorder-0.6.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.0/starburst-recorder-0.6.0-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.6.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.0/starburst-recorder-0.6.0.apk)（约 16 MB，正式签名）

## 0.5.2 · 2026-10-31

日期栏吸顶常驻，睡眠记上夜醒

### 这一版有什么

- **日期栏吸顶常驻**：日记、健康首页和摄入 / 体重 / 睡眠子页翻长列表时，日期与入口固定在顶部
- **睡眠能记夜醒了**：次数和醒来累计分钟都能填，睡眠卡和详情里直接显示
- **健康页更顺手**：摄入列表带食物缩略图、摄入页常驻食物库入口、体重卡手机布局修好、二级页返回按钮改成醒目的红色实心
- **导入导出更稳**：合并导入会比对体重、理想作息与称重设置，这些档案差异不再被静默覆盖

### 下载

- Windows 10/11：[`starburst-recorder-0.5.2-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.5.2/starburst-recorder-0.5.2-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.5.2.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.5.2/starburst-recorder-0.5.2.apk)（约 16 MB，正式签名）

## 0.5.1 · 2026-10-30

修好桌面端带图备份的导入报错

### 这一版有什么

- **修好了 Windows 桌面端导入备份时的报错**：带图片的日记和随记在「替换导入」时不再失败；只导入随记时，图片也不会被写坏
- **合并导入会提示图片差异**：正文一样、图片不同也算一处冲突，摘要里标出两边的图片张数，不再悄悄用备份覆盖本地照片

### 下载

- Windows 10/11：[`starburst-recorder-0.5.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.5.1/starburst-recorder-0.5.1-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.5.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.5.1/starburst-recorder-0.5.1.apk)（约 16 MB，正式签名）

## 0.5.0 · 2026-10-30

挑食物能看照片，估算值都加上说明

### 这一版有什么

- **挑食物时能看照片了**：食物库里的照片直接显示在「记一笔摄入」的选择列表里，点一下缩略图就能全屏放大、左右滑动看同一批食物的照片；配份量页和套餐成分里也带缩略图
- **健康数字加了提醒**：TDEE、推算 TDEE 和每份食物热量都是估算值——第一次进健康页会说明一次，之后摄入卡、称重卡、身体档案和 AI 回答旁都留一行小字，点开可看完整说明；真实代谢以医院体检和医生意见为准
- **健康三个子页的按钮栏与日记 / 随记统一**：摄入、睡眠、体重的操作按钮改成等宽实心按钮、两列排布；按钮数为奇数时回收站横跨整行，安卓窄屏上不再排成参差的三行、末行留出空位

### 下载

- Windows 10/11：[`starburst-recorder-0.5.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.5.0/starburst-recorder-0.5.0-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.5.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.5.0/starburst-recorder-0.5.0.apk)（约 16 MB，正式签名）

## 0.4.0 · 2026-10-30

随记与日记能放图片

### 这一版有什么

- **随记和日记能放图片了**：随记可以只发图片（拍照或从相册选），一条最多 9 张；日记正文用图片标记插图，阅读时图文混排；图片压缩后存在记录里，跟着备份走
- **健康首页瘦身**：三张卡改成指标卡，「理想作息」挪进睡眠卡（没建过档案也会自动建一份最简档案）
- **睡眠 / 体重记录能导入了**：记录级 JSON 文件可以单条导入（同一天的覆盖），还能跨天批量删除、导出；「数据与备份」的导入也认这种文件
- **导出更干净**：导出 Markdown / 纯文本和 AI 润色时自动剔除图片标记
- **弹窗在手机上不再被挡住**：所有对话框、图片查看器、助手抽屉都挂到最外层，安卓上不再被底部导航压住，也不会只剩半个面板

### 下载

- Windows 10/11：[`starburst-recorder-0.4.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.4.0/starburst-recorder-0.4.0-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.4.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.4.0/starburst-recorder-0.4.0.apk)（约 16 MB，正式签名）

## 0.3.1 · 2026-10-29

记账前先问一句「这一份合适吗」

### 这一版有什么

- **问 AI 改到记账之前**：加一份食物时，选好菜品和克数就能直接问「这一份吃下去合适吗」，AI 会带上这一份的营养、当天已吃的量和剩余额度一起回答；已经记进摄入列表的不再提供提问入口
- **键盘收起后窗口复位**：安卓上输入完、键盘消失后，界面不再停在上抬的位置；修在壳层，全站输入框统一生效

### 下载

- Windows 10/11：[`starburst-recorder-0.3.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.3.1/starburst-recorder-0.3.1-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.3.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.3.1/starburst-recorder-0.3.1.apk)（约 16 MB，正式签名）

## 0.3.0 · 2026-10-29

AI 助手开始能查你的记录

### 这一版有什么

- **AI 助手能查数据了**：不再只是聊天，它可以按日期、关键词翻你的日记、随记、收支和健康记录，回答里会写上查过哪些内容；页面和悬浮球共用同一套对话界面
- **健康记录拆出一级页**：摄入（`/health/intakes`）、睡眠（`/health/sleeps`）、体重（`/health/weights`）各有自己的明细页，日期导航跟日记页一样用；首页三张卡只留摘要、快捷记录和「查看记录」入口
- **体重趋势折线图**：称重卡上直接画折线，可切 3 / 5 / 7 / 30 天；点太稀时只给一句提示，不画误导性的线
- **睡眠条**：0 点放在正中间，实色是这一夜实际睡了多久，浅色是理想作息窗口；理想入睡与起床时间可以在睡眠页设置
- **预设库评价**：摄入、体重、睡眠三张卡会按预设库给一句小评价
- **食物库照片**：常用食物可以配一张 1:1 缩略图（长边 512），列表和详情都能看到，照片跟着备份走
- **挑选记录导出新增体重**：体重成为第 5 类可勾选记录；体重页和睡眠页也支持单条 JSON 导出
- **桌面端更新自动安装**：下载完成后直接拉起安装程序，1.2 秒后退出旧版本，不用再手动双击
- **长辈关怀字号修正**：字号只在总开关开着时生效，关掉后界面回到标准大小，已选的档位不会丢
- **桌面 SQLite 档案补齐**：理想作息、称重历史、称重提醒与食物照片字段都补进了数据库，老库自动迁移

### 下载

- Windows 10/11：[`starburst-recorder-0.3.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.3.0/starburst-recorder-0.3.0-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.3.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.3.0/starburst-recorder-0.3.0.apk)（约 16 MB，正式签名）

## 0.2.13 · 2026-10-29

长辈关怀、睡眠日记与称重提醒上线

### 这一版有什么

- **长辈关怀模式**：我的 → 长辈关怀独立设置页，四档字号（标准 / 大 / 特大 / 超大 = 100 / 115 / 130 / 150%）把整套界面等比放大；加大按钮、高对比、减少动效三个开关；危险操作要连点两次才执行
- **睡眠日记**：健康页记就寝、起床、质量与备注，时长自动算；软删除可撤销，另有回收站页；备份、导入、单条导出与 AI 整理原料都会带上睡眠
- **每周空腹称重与推算 TDEE**：身体档案的 TDEE 改叫「参考 TDEE」；称重卡里设每周称重日与提醒时刻，应用内横幅 + 系统通知（安卓走本地通知）；记录体重后，摄入条多出一条「推算 TDEE」（近 14 天真实摄入 ± 体重变化），数据不够就隐藏
- **问 ai 一下**：入口在「记一笔摄入」下面，五个预设问题 + 自由追问，带当天摄入、档案、三条线数值和本会话对话记忆
- **下载源可选**：版本页选 Gitee 或 GitHub，选中的先试、失败自动换另一个
- **单条记录导出新增睡眠**：挑选记录时可勾「睡眠」，和日记、随记、摄入、收支混在同一份文件里

### 下载

- Windows 10/11：[`starburst-recorder-0.2.13-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.13/starburst-recorder-0.2.13-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.2.13.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.13/starburst-recorder-0.2.13.apk)（约 16 MB，正式签名）

## 0.2.12 · 2026-10-28

安卓批量操作与弹窗溢出修好

### 这一版有什么

- **摄入列表的按钮统一了**：「批量」「回收站」改成一排小号实心按钮，和页面其他按钮同一套样式
- **安卓批量修好了**：返回键先退出批量、不再直接离开页面；换日期自动退出批量，免得删到看不见的记录；点选中圆点也能正常选中
- **弹窗不再溢出屏幕**：面板限高把刘海和手势条扣掉，内容再多也在面板里滚动；键盘弹出时视口跟着缩，输入框不会被顶出去
- **桌面窗口不超出屏幕**：窗口尺寸预设与恢复的位置都按当前屏幕可用区域收一收

### 下载

- Windows 10/11：[`starburst-recorder-0.2.12-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.12/starburst-recorder-0.2.12-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.2.12.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.12/starburst-recorder-0.2.12.apk)（约 16 MB，正式签名）

## 0.2.11 · 2026-10-28

界面支持九种语言

### 这一版有什么

- **九种界面语言**：简体中文、繁體中文、English、日本語、한국어、Deutsch、Français、Русский、Español，在「我的 → 设置 → 语言」里切换，立即生效并记住
- **文案全部接入语言键**：AI 报错、天气查询、导出文件的标题与文件名、备份文件名也跟着当前语言走；窗口标题会同步切换
- **一句话记餐的核对窗修好了**：逐项「存入食物库并记入」后，该项立刻从待处理里消失，不再一直显示未处理
- **弹窗不再被顶出屏幕**：内容多时在面板里滚动；输入后弹出的提示把面板撑高，也会自动回到顶部
- **单条记录可以单独导出**：日记卡、随记时间轴、健康摄入各带一个 JSON 导出，只给一条记录；批量导出窗改成按类别分页，一次只看一类
- **健康目标线跟着档案走**：今天按当前身体档案算，翻看过去的日子则用当天第一笔摄入时的档案，后来的体重改动不会改写历史

### 下载

- Windows 10/11：[`starburst-recorder-0.2.11-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.11/starburst-recorder-0.2.11-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.2.11.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.11/starburst-recorder-0.2.11.apk)（约 16 MB，正式签名）

## 0.2.10 · 2026-10-26

可以只挑几条记录导出

### 这一版有什么

- **可以只挑几条记录导出**：日记、随记、健康摄入、收支混着勾，单独发给 AI 或别人看，不必再导整库
- **三种格式任选**：Markdown 按日期和种类分节，纯文本干净好读，JSON 保留完整字段
- **入口有两处**：设置里的「数据与备份」，以及健康摄入列表的批量条

### 下载

- Windows 10/11：[`starburst-recorder-0.2.10-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.10/starburst-recorder-0.2.10-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.2.10.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.10/starburst-recorder-0.2.10.apk)（约 16 MB，正式签名）

## 0.2.9 · 2026-10-26

手机端三处布局跑偏摆正

### 这一版有什么

- **首页回到屏幕中间**：手机上图标和标题不再贴着头，整块内容落在可视区中间
- **长弹窗不再跑出屏幕**：内容多的弹窗在面板里自己滚，按钮和输入框都能滚到
- **顶栏下拉不再伸出屏幕**：窄屏上「插入」「文件」「工具」的菜单贴着边缘展开，不会从左边跑出去

### 下载

- Windows 10/11：[`starburst-recorder-0.2.9-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.9/starburst-recorder-0.2.9-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.2.9.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.9/starburst-recorder-0.2.9.apk)（约 16 MB，正式签名）

## 0.2.8 · 2026-10-26

AI 整理完还能接着聊，设置里能清缓存

### 这一版有什么

- **随记也有短编号**：每条随记带上 7 位编号，和日记一样方便指代；旧数据会自动补齐
- **AI 整理后可以接着聊**：生成草稿后继续提要求，每轮都给出完整新稿；手动改过的内容也会带上
- **AI 润色也能对话**：不满意就接着提要求，反复调整到顺眼再替换正文
- **手机更新下载更稳**：Gitee 和 GitHub 两个源各试一次，国内网络下不再卡在 GitHub
- **设置里能清缓存**：一键清掉临时文件和已下载的安装包；日记、随记、健康、收支和 AI 配置都不动

### 下载

- Windows 10/11：[`starburst-recorder-0.2.8-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.8/starburst-recorder-0.2.8-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.2.8.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.8/starburst-recorder-0.2.8.apk)（约 16 MB，正式签名）

## 0.2.7 · 2026-10-26

更新有进度条，主题加到九套

### 这一版有什么

- **手机更新能看见进度**：点下载会弹出进度面板，已下载多少、总大小多少一目了然，下载期间不会误关；完成才自动拉起系统安装
- **三套新主题**：松间、潮汐、樱雾加入，连同原有六套共 9 种底色；每套都带一层缓慢漂移的氛围光晕
- **界面更有生气**：换页、弹窗、提示条都有短促的入场动效，导航图标悬停轻抬、当前页发亮，按钮按下会回弹
- **换主题不再硬切**：底色、文字和描边会跟着短促过渡，整页颜色一起走
- **健康摄入完全收起**：默认只留标题、项数和「展开全部 N 条」，首屏留给后面的卡片

### 下载

- Windows 10/11：[`starburst-recorder-0.2.7-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.7/starburst-recorder-0.2.7-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.2.7.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.7/starburst-recorder-0.2.7.apk)（约 16 MB，正式签名）

## 0.2.6 · 2026-10-26

AI 整理能挑素材，也能翻旧账

### 这一版有什么

- **AI 整理可以挑素材**：随记、健康摄入、经济收支各自勾选；一样都没选会直接提示，不会空跑模型
- **整理时会翻旧账**：默认参考最近 14 天，也能只取前两天或自定义区间；起止填反会被拦住，旧记录只用来呼应，不会写成今天的事
- **导出能选范围和内容**：选中项 / 当天 / 自定义区间，日记与随记分开勾，天气和时间戳按需带上；JSON 仍是完整备份
- **健康首页更清爽**：摄入列表默认收起，给后续卡片留出首屏
- **应用内更新修好了**：安卓下载完成才提示成功，失败会明说，进度条不再提前消失
- **窄屏不再挤掉日期**：日记和健康页的日期完整显示，右侧入口自动换行；时间戳带上年份
- **官网「这一版有什么」看得清了**：深色背景下文字不再融进背景

### 下载

- Windows 10/11：[`starburst-recorder-0.2.6-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.6/starburst-recorder-0.2.6-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.2.6.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.6/starburst-recorder-0.2.6.apk)（约 16 MB，正式签名）

## 0.2.5 · 2026-10-26

数据格式加固，备份带上版本号

### 这一版有什么

- **数据格式加固**：行级校验把缺胳膊少腿的记录挡在门外，写坏的日期不再混进库
- **备份有了版本号**：文件版、数据版各记一个，以后升级不用担心旧记录读不出来
- **天气空值修好了**：没查到天气的日子，导出再导入不会凭空多出空字符串

### 下载

- Windows 10/11：[`starburst-recorder-0.2.5-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.5/starburst-recorder-0.2.5-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.2.5.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.5/starburst-recorder-0.2.5.apk)（约 16 MB，正式签名）

## 0.2.4 · 2026-10-26

每条记录标上建立与修改时间

### 这一版有什么

- **每条记录带时间戳**：标着「建于…」，真被编辑过才多一句「改于…」，不抢正文

### 下载

- Windows 10/11：[`starburst-recorder-0.2.4-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.4/starburst-recorder-0.2.4-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.2.4.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.4/starburst-recorder-0.2.4.apk)（约 16 MB，正式签名）

## 0.2.3 · 2026-10-26

六套主题上线，安卓大备份不再压垮应用

### 这一版有什么

- **六套主题模式**：深空 / 暮色 / 深夜 / 晴日 / 纸白 / 薄雾，配六种主题色自由组合
- **整理日记守住时刻**：随记的时间与事件强绑定，AI 不再拆条、并条、打乱顺序
- **下载带进度条**：应用内升级能看见下了多少
- **安卓导出修好了**：备份改分块写入，大备份也不会把应用压垮
- 按钮、空态、勾选框统一风格，补键盘焦点环

### 下载

- Windows 10/11：[`starburst-recorder-0.2.3-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.3/starburst-recorder-0.2.3-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.2.3.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.3/starburst-recorder-0.2.3.apk)（约 16 MB，正式签名）

## 0.2.2 · 2026-10-25

预设库挪到右上角，随记也能插入

### 这一版有什么

- **预设库挪到右上角**：日记和随记都能随时打开，随记也支持插入预设了
- 修预设库返回按钮多一个箭头的问题

### 下载

- Windows 10/11：[`starburst-recorder-0.2.2-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.2/starburst-recorder-0.2.2-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.2.2.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.2/starburst-recorder-0.2.2.apk)（约 16 MB，正式签名）

## 0.2.1 · 2026-10-25

食物库顺手了，一句话记餐先核对

### 这一版有什么

- **食物库好用了**：按名字排序，行尾操作收进菜单，点一行看只读详情
- **一句话记摄入更聪明**：先核对食物库，未命中的逐条决定要不要新建
- 官网下载区加了历史版本入口

### 下载

- Windows 10/11：[`starburst-recorder-0.2.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.1/starburst-recorder-0.2.1-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.2.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.1/starburst-recorder-0.2.1.apk)（约 16 MB，正式签名）

## 0.2.0 · 2026-10-25

版本页与应用内更新上线

### 这一版有什么

- **版本页上线**：「我的 → 版本」里检查更新、进入官网两个入口
- **应用内更新**：启动时静默查一次新版，能直接下载安装包并拉起安装
- 中文界面的更新说明改用中文；Windows 安装包压到约 95 MB

### 下载

- Windows 10/11：[`starburst-recorder-0.2.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.0/starburst-recorder-0.2.0-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.2.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.0/starburst-recorder-0.2.0.apk)（约 16 MB，正式签名）

## 0.1.0 · 2026-10-25

首个正式版：日记、随记、AI 整理与健康记录一起上线

### 这一版有什么

- **首个正式版本**：日记一天一张纸条、随记走时间轴，另有只读纸面视图、回收站和批量操作
- **AI 整理**：三种口气可选，确认后才写入；接口兼容 OpenAI，也可以指向本机模型
- **图片导入**：拍一张手写页，交给视觉模型认成文字送进编辑页
- **天气**：每天查一次 Open-Meteo，结果要你点「填上」才写入
- **健康**：身体档案、TDEE、食物库与套餐、每日热量与蛋白进度
- **备份**：导出 Markdown / 纯文本 / 完整 JSON；导入会合并并逐条处理冲突
- 中英双语界面、深浅两套主题

### 下载

- Windows 10/11：[`starburst-recorder-0.1.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.1.0/starburst-recorder-0.1.0-setup.exe)（约 95 MB）
- Android 10 以上：[`starburst-recorder-0.1.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.1.0/starburst-recorder-0.1.0.apk)（约 16 MB，正式签名）
