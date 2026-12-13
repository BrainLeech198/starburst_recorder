## 1.0.3 · 2026-12-13

AI 助手长对话现在不再受 60 条消息上限影响。对话保存在 IndexedDB，旧存档会在启动时安全迁移；备份与云同步仍包含完整对话。

### 改进

- **延续长对话**：每段会话不再按消息条数裁剪，超过 60 条的历史也会在刷新后保留。AI 请求仍按模型上下文窗口压缩历史，设备存储容量仍是实际边界。
- **更可靠的本地存档**：旧版 localStorage 对话先迁入 IndexedDB，确认写入成功后才清理旧副本；备份导入导出和云同步均等待会话写入完成。存储异常时助手会显示提示。

升级会迁移旧版仍保存的消息；旧版本已经裁掉的更早消息无法恢复。

### Android 更新

1.0.3 沿用 1.0.0 的包名与签名，可覆盖更新已安装的 1.0.0、1.0.1 或 1.0.2 并保留应用数据。0.27.0 及更早版本需按迁移公告备份并验证恢复。

### 下载

- Windows 10/11：[starburst-recorder-1.0.3-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3-setup.exe) · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3-setup.exe)
- Android 10 以上：[starburst-recorder-1.0.3.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3.apk)（与 1.0.0 相同签名） · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3.apk)

本地优先的个人记录工具，内置 AI：记录默认保存在本机，无需注册；云同步尚未开放。AI 使用你自己准备的模型和 Key。

## 1.0.1 · 2026-12-13

AI 记录入口现在可以用图片辅助填写，AI 助手也能直接拍照添加附件。

### 新增

- **图片识别记录**：收支、训练、摄入、体重和围度可从图片预填记录；提交前可检查并编辑识别结果。
- **助手直接拍照**：加号菜单增加拍照入口。手机使用设备相机，桌面端可使用可用摄像头；图片可预览、移除后再发送。
- **更清楚的图片输入**：支持图片的模型才会收到图片；照片作为本次输入，不会自动保存成记录或发送。

### Android 更新

1.0.1 沿用 1.0.0 的包名与签名，可在已安装 1.0.0 的设备上覆盖更新并保留应用数据。0.27.0 及更早版本使用旧签名，不能直接覆盖安装 1.0.0 及之后版本；迁移前请按下方公告导出并验证备份。

### 下载

- Windows 10/11：[starburst-recorder-1.0.1-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.1/starburst-recorder-1.0.1-setup.exe) · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.1/starburst-recorder-1.0.1-setup.exe)
- Android 10 以上：[starburst-recorder-1.0.1.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.1/starburst-recorder-1.0.1.apk)（与 1.0.0 相同签名） · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.1/starburst-recorder-1.0.1.apk)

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

- **睡眠分期与夜醒**：深睡、浅睡和快速眼动都有记录时，总睡眠严格按三项相加；分期不完整时按在床时长扣除已知清醒时间。睡眠卡片展示各阶段时间轴和夜醒起止时刻。
- **AI 睡眠识别**：识别夜醒分钟与清晰可读的分期区间；从曲线估算的时间会标明并可在保存前校对。历史汇总数据不会被伪造为具体阶段顺序。

### 下载

- Windows 10/11：[starburst-recorder-0.26.1-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1-setup.exe) · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1-setup.exe)
- Android 10 以上：[starburst-recorder-0.26.1.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1.apk)（正式签名） · [GitHub 备用](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1.apk)

## 0.26.0 · 2026-12-08

训练记录可以保存模板、复用上一场并查看动作进步；安卓备份导出会显示文件写入进度。Windows 局域网服务器新增连接二维码和地址复制，Android 可扫码填入服务器地址。

### 新增

- **训练模板和动作进步**：保存常用训练后可以再次套用；查看近 30 天动作趋势和与上次的比较。自定义动作可以建立个人标签，旧记录也能接续到对应动作。
- **复用训练记录**：从最近训练快速开始，减少重复填写动作和组数。
- **局域网连接快捷操作**：Windows 服务器页按地址显示二维码并提供复制，Android 扫码后自动填入地址；证书指纹核对和一次性配对仍需完成。

### 改进

- **安卓备份导出进度**：选择保存位置后，可以看到备份文件的写入大小；完成、取消或失败都会给出结果。ZIP 格式不变，旧版 JSON 仍可导入。

### 当前限制

- **同步功能仍在验收**：局域网同步需要两台设备完成配对、上传和恢复验证，不能作为唯一备份。官方云服务尚未开放；记录不会自动上传到官方云端。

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

### 改进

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

### 改进

- **多日期重复**：每周可选多个星期；每月可选 1–31 号；每年可选多个具体月日。某月不存在的日期会跳过，2 月 29 日只在闰年触发，规则从开始日期持续到截止日期。
- **提醒覆盖更多日期规则**：桌面应用保持打开时可按时通知；Android 授权后由系统排程，包含一次性日程；网页关闭后的提醒需要在设置的提醒页开启推送。
- **规则同步**：日程备份导入导出及 AI 创建、编辑日程都会保留所选日期规则。

### 下载

- Windows 10/11：[starburst-recorder-0.23.2-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.2/starburst-recorder-0.23.2-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.2.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.2/starburst-recorder-0.23.2.apk)（正式签名）

## 0.23.1 · 2026-11-21

把健康目标和健康分析收进同一个入口，在一页管理目标并查看近 30 天数据。

### 改进

- **统一健康分析入口**：健康首页将「健康分析」移到「身体测量」同一行；目标设置与近 30 天分析集中在健康分析页。
- **保留旧目标地址**：旧 `/health/goals` 书签会自动打开合并后的健康分析页。

### 下载

- Windows 10/11：[starburst-recorder-0.23.1-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.1/starburst-recorder-0.23.1-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.1.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.1/starburst-recorder-0.23.1.apk)（正式签名）

## 0.23.0 · 2026-11-21

日程打卡可修改，健康趋势口径更可靠，内置 AI 也能按需读取应用功能指南。

### 改进

- **打卡记录可修改**：可调整每日打卡的内容、照片和实际时间；重复任务只在安排生效的日期显示，历史清单更清楚。
- **健康趋势更一致**：趋势与推算排除今天，过滤有邻近数据支持的体重突变并使用 7 日滚动均值；样本不足或推算低于基础代谢保护线时不显示推算值，周趋势与区间变化使用同一口径。
- **助手了解应用功能**：新增内置应用指南，覆盖主要页面、关键规则、提醒平台差异和代码入口；助手按问题需要读取，不会因此自动读取个人记录。

### 下载

- Windows 10/11：[starburst-recorder-0.23.0-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.0/starburst-recorder-0.23.0-setup.exe)
- Android 10 以上：[starburst-recorder-0.23.0.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.0/starburst-recorder-0.23.0.apk)（正式签名）

## 0.22.1 · 2026-11-20

首页切换更容易找到，窄屏与宽屏排版更协调，悬浮助手不再压住底部导航。

### 改进

- **切换入口更清楚**：首页与今日清单切换移到内容区左上角，选中状态明确，也支持键盘切换。
- **首屏更舒展**：调整首页与今日清单的起始位置和卡片间距；窄屏下菜单与切换入口保持分开。
- **导航不再被悬浮球遮挡**：悬浮助手会停在手机底部导航上方，自动贴边时也会保持间距。
- **空状态操作更可靠**：未配置 AI 时图片导入和 AI 整理仍可点开配置提示；没有记录时不显示无效的批量操作，搜索提示也不再提到不存在的标签。

### 下载

- Windows 10/11：[starburst-recorder-0.22.1-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.22.1/starburst-recorder-0.22.1-setup.exe)
- Android 10 以上：[starburst-recorder-0.22.1.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.22.1/starburst-recorder-0.22.1.apk)（正式签名）

## 0.22.0 · 2026-11-20

首页分为两个视图；日程、提醒权限和更新操作更清楚。

### 改进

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

### 改进

- **当天日记直接保存**：从当天页新建的日记会存到所选日期并返回当天；保存弹窗和成功提示会说明结果。普通日记的「另存为」仍可自行选择日期。
- **训练提示更具体**：点选记提示添加动作、填写时长或写备注；快速有氧提示填写时长或距离。动态错误会由屏幕阅读器播报。

### 下载

- Windows 10/11：[starburst-recorder-0.21.5-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.5/starburst-recorder-0.21.5-setup.exe)
- Android 10 以上：[starburst-recorder-0.21.5.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.5/starburst-recorder-0.21.5.apk)（正式签名）

## 0.21.4 · 2026-11-20

日程卡片可直接打开打卡和历史记录；明信片完整保留照片比例，重复计划清楚显示起止日期。

### 改进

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

### 改进

- **今日清单默认收起**：首页先显示前三项，可展开查看剩余任务，也可随时收起。
- **分享入口更集中**：点右上角三点，可直接扫码或导入分享码。

### 下载

- Windows 10/11：[starburst-recorder-0.21.2-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.2/starburst-recorder-0.21.2-setup.exe)
- Android 10 以上：[starburst-recorder-0.21.2.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.2/starburst-recorder-0.21.2.apk)（正式签名）

## 0.21.1 · 2026-11-19

从当天页快速新增记录后，保存会回到正在查看的日期。

### 改进

- **当天新增后回到当天**：从当天页新增日记、收支、饮食、睡眠、训练或日程，保存成功后回到原日期，刚记的内容会出现在时间线上。
- **取消保持原处**：取消或关闭编辑不会误当成保存，不会跳离当前页面。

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

首页新增训练入口，训练记录页操作更集中，训练组表单在手机上更紧凑。

### 这一版有什么

- **首页可直接进入训练**：训练卡片加入首页，并适配窄屏布局。
- **训练常用操作移到页首**：新增、复制、模板、批量、回收站、计划和导入更容易找到。
- **训练组表单更精简**：次数与负重保持在主区域；休息时长和 RPE 收入可展开的可选字段。

### 下载

- Windows 10/11：[starburst-recorder-0.19.2-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.2/starburst-recorder-0.19.2-setup.exe)
- Android 10 以上：[starburst-recorder-0.19.2.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.2/starburst-recorder-0.19.2.apk)（正式签名）

## 0.19.1 · 2026-11-13

睡眠时间轴扩展为 48 小时并综合记录着色；身体测量新增多围度和趋势；训练加入独立进度、周回顾、模板、自设目标与手动 AI 点评。

## 0.19.0 · 2026-11-13

新增腰围记录与趋势、AI 健康报告预览，并改进训练入口和一餐多项摄入记录。

## 0.18.2 · 2026-11-13

修正手动检查更新会重复打开旧结果的问题；现在每次检查都会重新读取发布信息。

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

### 这一版有什么

- **日历 AI 回顾覆盖完整月份和年份**：修正月末与年末比较范围，并按有摄入记录的天数计算年度日均热量。
- **AI 模型成为独立备份分区**：可分别导出或恢复模型配置；旧备份自动迁移，口令只在选择含密钥的模型分区时询问。
- **收支周/月趋势改为双折线图**：收入与支出在同一时间轴上更容易对照。
- **官网增加网页版直达和手机导航菜单**：首屏仍保留下载入口。

## 下载

| 平台 | 文件 |
| --- | --- |
| Windows 10/11 | `starburst-recorder-0.17.4-setup.exe`（约 96 MB） |
| Android 10 以上 | `starburst-recorder-0.17.4.apk`（约 62 MB，正式签名） |

安卓为侧载安装，需要允许「安装未知来源应用」。之前装过 debug 测试包的，要先卸载再装这一版（签名不同，覆盖安装会失败）。
存储跟着平台走：桌面是 SQLite，浏览器与 WebView 里是 IndexedDB。

## 已知限制

0.17.4 仍是早期版本，数据格式也可能在版本之间变化，升级前先导出一份备份。旧备份仍可直接导入；AI 对话会随备份一起走，带图片附件时会明显变大。安卓的健康应用导入属于实验功能，尚未做真机验证，读不到时请反馈。

**重要：0.13.1 之前导出的备份文件可能含有明文模型名称和 API Key。** 若旧备份曾存到网盘、邮箱或发给别人，请到模型服务后台撤销之前用过的 API Key，再重新生成并在「AI 设置」里填写。0.13.1 起导出时可以加口令加密 `apiKey`，但**只保护以后新导出的文件**，已经导出的旧文件不会自动变安全。

**关于网页版提醒**：要实现「应用关着也能收到提醒」，就必须有一个服务器知道你「几点要提醒」。所以上传的是提醒位（几点、哪一类），**不是提醒内容**——服务器不知道你 8:00 要称重，更看不到你的日程标题、训练项目或日记。

**关于订阅**：目前邮件投递尚未启用，因此不会发送订阅邮件。启用后，邮箱会由 Cloudflare 存储并由邮件服务商处理，仅用于公告邮件；退订会从服务端删除订阅记录。

MIT 许可。镜像仓库：https://github.com/BrainLeech198/starburst_recorder

## 0.17.2 · 2026-11-11

### 这一版有什么

- **无图记录也有整齐的缩略图**：收支记录、摄入历史、食物和套餐列表在没有照片时显示对应的插画占位图；已有照片仍按需读取并可预览。

## 下载

| 平台 | 文件 |
| --- | --- |
| Windows 10/11 | `starburst-recorder-0.17.2-setup.exe`（约 96 MB） |
| Android 10 以上 | `starburst-recorder-0.17.2.apk`（约 62 MB，正式签名） |

安卓为侧载安装，需要允许「安装未知来源应用」。之前装过 debug 测试包的，要先卸载再装这一版（签名不同，覆盖安装会失败）。
存储跟着平台走：桌面是 SQLite，浏览器与 WebView 里是 IndexedDB。

## 0.17.1 · 2026-11-09

### 这一版有什么

- **食物库与摄入挑选更好找**：食物库支持按名称搜索和标签筛选；摄入食物与套餐选择支持按名称或添加时间排序、切换正反序。列表分批显示，照片按需读取。
- **日记、随记和收支浏览更轻**：切换日期、打开归档、搜索、周/月回顾时先读摘要；图片只在需要显示或打开时读取。
- **助手与批量操作减少整库读图**：AI 回顾、引用、确认写入、睡眠批量列表和记录导入只查所需摘要或记录；明确查看旧照片与完整备份仍保留原图。

## 下载

| 平台 | 文件 |
| --- | --- |
| Windows 10/11 | `starburst-recorder-0.17.1-setup.exe`（约 96 MB） |
| Android 10 以上 | `starburst-recorder-0.17.1.apk`（约 62 MB，正式签名） |

安卓为侧载安装，需要允许「安装未知来源应用」。之前装过 debug 测试包的，要先卸载再装这一版（签名不同，覆盖安装会失败）。
存储跟着平台走：桌面是 SQLite，浏览器与 WebView 里是 IndexedDB。
