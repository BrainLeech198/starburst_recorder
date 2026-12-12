/**
 * 官网文案。和 App 的 shared/i18n/messages 保持同样的习惯：
 * 一份 key 对应两种语言，切换时整页替换。
 * 只带纯文本；需要属性的地方由 app.js 单独处理。
 */
window.SITE_I18N = {
  zh: {
    'meta.title': '星芒记录者 · 把零散的日子，攒成看得见的自己',
    'meta.description':
      '星芒记录者是本地优先的个人记录工具：核心记录保存在设备上。AI 只连接你配置的服务，网页离线提醒只同步提醒时间和类别。支持 Windows、Android 与 PWA。',

    'a11y.skip': '跳到正文',

    'app.name': '星芒记录者',
    'app.nameEn': 'Starburst Recorder',
    'app.tagline': '把零散的日子，攒成看得见的自己。',

    'nav.features': '功能',
    'nav.ai': 'AI',
    'nav.shots': '截图',
    'nav.download': '下载',
    'nav.skills': '技能',
    'nav.label': '站点导航',
    'nav.menu': '打开导航菜单',
    'nav.close': '关闭导航菜单',

    'skillsPage.title': '星芒技能库',
    'skillsPage.lead':
      '技能包决定助手怎么想、按什么步骤做事。下载后装进 App，助手遇到合适的任务就会照这套步骤来。',
    'skillsPage.howTitle': '怎么装进 App',
    'skillsPage.how':
      '打开 App → 设置 → 助手 → 技能，点「查看官网技能」，选一个就能装上；也可以下载 JSON 再点「从文件导入」。',
    'skillsPage.builtinTitle': '内置技能',
    'skillsPage.builtinNote':
      '头脑风暴、周复盘、睡眠教练、收支复盘、日记润色已经内置，不用下载。',
    'skillsPage.trust':
      '技能只是提示词层面的方法包，不会获得你的记录，也不会多出任何数据权限；装之前可以先打开 JSON 看一眼。',
    'skillsPage.download': '下载技能文件',
    'skillsPage.version': '版本',
    'skillsPage.author': '作者',
    'skillsPage.empty': '技能目录没读出来，刷新页面再试一次。',
    'skillsPage.back': '返回首页',
    'skillsPage.meta': '星芒记录者的助手技能库：下载 JSON 技能包，装进 App 就能用。',

    'hero.eyebrow': '本地优先 · 内置 AI',
    'announcement.eyebrow': '重要公告 · 2026-12-13',
    'announcement.title': 'Android 后续更新与数据备份说明',
    'announcement.status': '当前 Android 正式版为 0.27.0，现有安装可以继续使用。发布签名密钥目前未找到，0.27.1 尚未发布 Android 安装包。我们正在继续查找原密钥；如果无法恢复，后续可能改用新签名。Android 不允许新证书直接覆盖旧证书安装的同包名应用，因此届时可能需要卸载旧版再安装新包。方案尚未最终确定，请不要现在卸载或重装。',
    'announcement.warning': 'Android 卸载会删除应用专属数据。若后续确需卸载，务必先按下面步骤导出完整备份，并把备份文件保存到手机应用目录之外；没有确认文件可用前不要卸载。',
    'announcement.exportTitle': '卸载前：导出完整备份',
    'announcement.step1': '打开星芒记录者，进入「我的」→「数据与备份」。',
    'announcement.step2': '点击「导出数据…」（整库备份），不要使用只导出选中几条记录的导出功能。备份选择页默认全选；请确认所有数据分区均已勾选，包括日记、随记、日程、健康、训练、收支、助手对话与偏好设置。',
    'announcement.step3': '如果 AI 模型配置含密钥，保持 AI 密钥加密选项开启。记住并妥善保管加密口令；忘记口令将无法恢复加密内容。若启用其他数据加密，也同样需要保管口令。',
    'announcement.step4': '按提示完成导出，在系统文件选择器中把 ZIP 备份保存到「下载」或你选择的共享文件夹，不要只留在应用数据目录。导出完成后打开文件管理器确认 ZIP 文件存在且大小大于 0；再复制一份到电脑或其他安全位置。文件损坏、找不到或无法确认完整时不要卸载。',
    'announcement.importTitle': '安装后：导入并核对备份',
    'announcement.restore1': '安装新包并首次打开后，进入「我的」→「数据与备份」，点击「导入」，选择刚才保存的 ZIP 文件。',
    'announcement.restore2': '选择备份中的全部分区；若系统询问导入方式，优先选「融合 / 合并」，不要选会清空当前数据的「替换」。输入导出时设置的口令以解锁加密分区。',
    'announcement.restore3': '等待导入报告完成，检查日记、健康、收支、训练、助手对话及设置等重要内容，并确认 AI 模型配置需要的密钥已恢复。确认数据正常前，请保留 ZIP 原件和旧安装中的数据，不要清理备份。',
    'announcement.footer': '我们会在原签名密钥查找结果和后续安装方案确认后更新本公告。请只从本官网或项目正式 Release 获取安装包；目前无需卸载现有应用。',
    'hero.sub':
      '随手记下今天，AI 帮你整理成完整的日记；也可以直接问助手，让它查记录、记账、写随记或记睡眠。核心记录保存在本机；AI 按需发送到你配置的服务，网页离线提醒只同步时间和类别。Windows 和 Android 用的是同一份代码。',
    'hero.cta': '打开网页版',
    'hero.download': '下载电脑版 / Android',
    'hero.source': '看源码',
    'hero.meta.local': '数据在本地',
    'hero.meta.noAccount': '不用注册',
    'hero.meta.bilingual': '九种语言',
    'hero.meta.platform': 'Windows / Android',
    'hero.slip1': '早上把阳台的花搬进来，晚上沿河跑了三公里，回来煮了碗面。',
    'hero.slip2': '没什么大事，把拖了很久的报销单交了。',
    'hero.slipAi': 'AI 已整理',

    'features.kicker': '功能',
    'features.title': '一张纸上的生活',
    'features.desc':
      '日记、随记、健康、训练、收支与日历都在一处，AI 助手能聊天也能动手；日程、周视图和月度回顾也接上了。',
    'features.diary': '日记',
    'features.diaryDesc':
      '随手记一句、按天翻看，也能导入手写照片让 AI 认成文字；标签与搜索能把旧日子翻出来。',
    'features.notes': '随记',
    'features.notesDesc':
      '一句话先扔进来，不用挑日子；能打标签、能搜索，也能按天回看，之后再慢慢整理。',
    'features.health': '健康',
    'features.healthDesc':
      '饮食、睡眠、体重与 TDEE 都在一页：食物库算热量与蛋白，称重推算每日消耗，小憩也能单独记。',
    'features.training': '训练',
    'features.trainingDesc':
      '力量、有氧、拉伸、球类分开记，动作库按肌群找；能复制上次、按周排计划，到点提醒。',
    'features.finance': '财务',
    'features.financeDesc':
      '每笔收支可带票据照片，按日 / 月 / 年翻账；分类占比与半年趋势画成图，删掉的还能从回收站捞回来。',
    'features.calendar': '日历',
    'features.calendarDesc':
      '月历混出日记、健康与收支的深浅；点进一天就是时间轴，日程可重复、能提醒，还有周视图与月度回顾。',
    'features.assistant': 'AI 助手',
    'features.assistantDesc':
      '查记录、记账、写随记、记睡眠都能交给它，写入前先给预览；多段对话、附件、长期记忆与技能包都在。',
    'features.appearance': '外观',
    'features.appearanceDesc':
      '六套主题模式配六种主题色，深浅冷暖都能调到顺眼；连纸上那支笔的颜色也跟着走。',
    'features.ready': '已可用',
    'features.wip': '建设中',

    'ai.kicker': 'AI 助手',
    'ai.title': '随手记一句，剩下的交给 AI',
    'ai.desc':
      '那天发生了什么、当时是什么心情——你不用写得完整，AI 会按你选的口气重组，确认之后才写进去。也可以直接问助手，让它查记录、记账、写随记或记睡眠；写操作先给预览，确认后才落库。',
    'ai.before': '你写的',
    'ai.raw': '10.24 阴 早上去医院拿报告，医生说没事，回来的路上买了个红薯。',
    'ai.arrow': 'AI 整理',
    'ai.after': 'AI 写的',
    'ai.polished':
      '今天去医院拿体检报告。医生翻了两页，说各项都正常，让我别老熬夜。出来的时候天阴着，风有点凉，在路口买了个烤红薯，捧在手里一路暖到家。',
    'ai.stepsTitle': '用之前先准备一个模型',
    'ai.step1':
      '在「设置 → 助手 → AI」里填服务地址和 Key：OpenAI、DeepSeek、通义，或者本机跑的 Ollama 都行，只要兼容 OpenAI 接口',
    'ai.step2': '回到日记，选一条记录点「AI 整理」，挑一种口气',
    'ai.step3': '看一眼结果，确认之后才写进正文',
    'ai.assistantNote':
      '助手不止整理日记：可以按本周或本月记录先起一份周报 / 月报；多段对话各自保留上下文，一条消息最多带三个图片或文本附件；常用做法还能装成技能包。',
    'ai.keyNote':
      '应用不附带 AI 额度和 Key：模型与费用都在你自己的账号下，Key 只存在本机设置里。',

    'shots.kicker': '截图',
    'shots.title': '长这样',
    'shots.desc': '没有花哨的仪表盘，一天就是一张纸，翻过去就是前一天。',
    'shots.diary': '日记：按天翻，纸条上只留摘要',
    'shots.health': '健康：今天的摄入与蛋白进度',
    'shots.edit': '编辑页：写在稿纸上',
    'shots.diaryAlt': '日记页：一天一张纸条，顶部有日期与星期',
    'shots.healthAlt': '健康页：今日摄入进度条与蛋白进度',
    'shots.editAlt': '编辑页：正文写在稿纸一样的横线上',

    'privacy.kicker': '隐私',
    'privacy.title': '核心记录留在本机，外发由你选择',
    'privacy.noCloud': '核心记录保存在本机',
    'privacy.noCloudDesc': '日记、健康、训练和收支保存在本机。开启网页离线提醒时，只同步提醒时间和类别，不上传标题或正文。',
    'privacy.export': '导出即备份',
    'privacy.exportDesc': '完整备份默认导出为 ZIP，旧版 JSON 仍可导入；桌面上数据也可以直接复制。',
    'privacy.aiTitle': 'AI 只连你指定的服务',
    'privacy.aiDesc':
      '只有你点「AI 整理」或向助手提问时，相关记录才会发送到你配置的模型服务。AI 提供商按其自身政策处理请求。',

    'download.kicker': '下载',
    'download.title': '拿一份回去用',
    'download.desc': '0.26.0 仍是早期版本，升级前请先导出备份。局域网同步仍在验收，不能作为唯一备份；官方云同步尚未开放。0.13.1 之前的备份可能含明文模型名称和 API Key；若旧备份曾外传或存到云端、邮件，请撤销旧 Key 并重新生成。',
    'download.web': '网页版',
    'download.webMeta': '浏览器直接使用 · 支持安装为 PWA',
    'download.webDesc': '无需下载安装，打开即可使用；也可以添加到主屏幕，像应用一样启动。',
    'download.webCta': '打开网页版',
    'download.windows': 'Windows 安装包',
    'download.windowsMeta': 'Windows 10/11 · 约 96 MB',
    'download.windowsDesc': '双击安装，开始菜单里就是它。桌面端数据存成 SQLite，可以直接复制走。',
    'download.android': 'Android APK',
    'download.androidMeta': 'Android 10 以上 · 约 62 MB',
    'download.androidDesc': '侧载安装，需要允许「安装未知来源应用」。手机上是同一套界面，数据留在本机。',
    'download.note': '当前版安装包优先由 Gitee 提供大陆下载，GitHub 保留完整版本历史并作备用；历史版本请从 GitHub 下载。',

    'changelog.kicker': '更新日志',
    'changelog.title': '每一版改了什么',
    'changelog.back': '← 回到下载',
    'download.historyLink': '历史版本与更新日志，每版都附下载 →',

    'footer.version': '版本 0.26.0',
    'footer.tagline': '核心记录保存在本机，AI 与网页推送按需连接',
    'footer.admin': '管理员入口',
  },

  en: {
    'meta.title': 'Starburst Recorder · Turn scattered days into a self you can see',
    'meta.description':
      'Starburst Recorder is a local-first personal recorder. Core records stay on your device; AI uses the service you configure, and web push syncs only reminder times and categories. Available on Windows, Android and as a PWA.',

    'a11y.skip': 'Skip to content',

    'app.name': 'Starburst Recorder',
    'app.nameEn': '星芒记录者',
    'app.tagline': 'Turn scattered days into a self you can see.',

    'nav.features': 'Features',
    'nav.ai': 'AI',
    'nav.shots': 'Screenshots',
    'nav.download': 'Download',
    'nav.skills': 'Skills',
    'nav.label': 'Site navigation',
    'nav.menu': 'Open navigation menu',
    'nav.close': 'Close navigation menu',

    'skillsPage.title': 'Starburst Skills',
    'skillsPage.lead':
      'Skill packs decide how the assistant thinks and what steps it follows. Install one in the app and it will use those steps whenever a task fits.',
    'skillsPage.howTitle': 'How to install',
    'skillsPage.how':
      'Open the app → Settings → Assistant → Skills, tap “Browse site skills”, and install one. You can also download the JSON and use “Import from file”.',
    'skillsPage.builtinTitle': 'Built-in skills',
    'skillsPage.builtinNote':
      'Brainstorm, weekly review, sleep coach, spending review and diary polish are built in — no download needed.',
    'skillsPage.trust':
      'A skill is only a prompt-level method pack. It never gets your records and grants no extra data access; open the JSON first if you want to check.',
    'skillsPage.download': 'Download skill file',
    'skillsPage.version': 'Version',
    'skillsPage.author': 'Author',
    'skillsPage.empty': 'Could not load the skill catalog. Refresh the page and try again.',
    'skillsPage.back': 'Back to home',
    'skillsPage.meta':
      'Assistant skills for Starburst Recorder: download JSON skill packs and use them in the app.',

    'hero.eyebrow': 'Local-first · AI inside',
    'announcement.eyebrow': 'Important notice · 2026-12-13',
    'announcement.title': 'Android update and data backup notice',
    'announcement.status': 'The latest official Android release is 0.27.0, and your current installation can keep working. The release signing key is currently missing, so version 0.27.1 has no Android package. We are still looking for the original key. If it cannot be recovered, a future build may use a new signing key. Android will not let a differently signed package overwrite the existing app with the same package name, so uninstalling the old app before installing a replacement may be necessary. The plan is not final. Do not uninstall or reinstall now.',
    'announcement.warning': 'Uninstalling an Android app removes its app-specific data. If uninstalling becomes necessary, first export a complete backup using the steps below and save it outside the app folder. Do not uninstall until you have confirmed the backup file is usable.',
    'announcement.exportTitle': 'Before uninstalling: export a full backup',
    'announcement.step1': 'Open Starburst Recorder and go to “Me” → “Data and backup”.',
    'announcement.step2': 'Tap “Export data…” for a full backup. Do not use the export option that only saves selected records. All sections are selected by default; confirm every section is checked, including diary, quick notes, schedules, health, training, spending, assistant chats and preferences.',
    'announcement.step3': 'If your AI model configuration contains keys, leave AI key encryption enabled. Keep the encryption passphrase safe; encrypted content cannot be recovered without it. Keep the passphrase for other encrypted data too.',
    'announcement.step4': 'Finish the export and save the ZIP through the system file picker to Downloads or another shared folder outside the app data directory. In a file manager, confirm the ZIP exists and is larger than 0 bytes, then copy it to a computer or another safe location. Do not uninstall if the file is missing, damaged or unverified.',
    'announcement.importTitle': 'After installation: import and check the backup',
    'announcement.restore1': 'After installing and opening the new package, go to “Me” → “Data and backup”, tap “Import”, and select the saved ZIP file.',
    'announcement.restore2': 'Select every backup section. If asked how to import, prefer “Merge”; do not choose “Replace”, which can clear current data. Enter the passphrase used during export to unlock encrypted sections.',
    'announcement.restore3': 'Wait for the import report, then check important diary, health, spending, training, assistant chat and preference data. Confirm any required AI model keys were restored. Keep the original ZIP and old installation data until everything is verified; do not clean up the backup.',
    'announcement.footer': 'We will update this notice after the original key search and replacement plan are confirmed. Download packages only from this website or an official project release. You do not need to uninstall your current app now.',
    'hero.sub':
      'Jot down today and let AI shape it into a finished entry — or ask the assistant to look things up, log spending, write a note or record your sleep. Core records stay on this device; AI goes to the service you configure, and web push syncs only reminder times and categories. Windows and Android run the same code.',
    'hero.cta': 'Open web app',
    'hero.download': 'Download for Windows / Android',
    'hero.source': 'View source',
    'hero.meta.local': 'Data on your device',
    'hero.meta.noAccount': 'No sign-up',
    'hero.meta.bilingual': 'Nine languages',
    'hero.meta.platform': 'Windows / Android',
    'hero.slip1': 'Moved the balcony plants inside this morning, ran three kilometres by the river, came home and made noodles.',
    'hero.slip2': 'Nothing big today — finally filed that expense report.',
    'hero.slipAi': 'AI reshaped',

    'features.kicker': 'Features',
    'features.title': 'A life kept on paper slips',
    'features.desc':
      'Diary, quick notes, health, training, spending and calendar live in one place, with an assistant that can chat and act — plus schedules, a week view and monthly reviews.',
    'features.diary': 'Diary',
    'features.diaryDesc':
      'Jot a line, flip back by day, or import handwritten pages and let AI read them; tags and search bring old days back.',
    'features.notes': 'Quick notes',
    'features.notesDesc':
      'Drop a line in first, no date-picking needed; tag it, search it, look back by day, and tidy it up later.',
    'features.health': 'Health',
    'features.healthDesc':
      'Food, sleep, weight and TDEE on one page: the food library counts calories and protein, weigh-ins estimate daily burn, and naps get their own record.',
    'features.training': 'Training',
    'features.trainingDesc':
      'Log strength, cardio, stretching and ball sports separately, with an exercise library by muscle group; repeat last time, plan the week and get reminders.',
    'features.finance': 'Finance',
    'features.financeDesc':
      'Attach receipt photos, switch between day, month and year; category share and a six-month trend are charted, and deleted entries wait in the recycle bin.',
    'features.calendar': 'Calendar',
    'features.calendarDesc':
      'The month grid blends diary, health and spending into one shade; open a day for its timeline, with recurring reminders, a week view and monthly reviews.',
    'features.assistant': 'AI assistant',
    'features.assistantDesc':
      'Ask it to look things up, log spending, write a note or record sleep — it previews every write before saving. Multiple chats, attachments, long-term memory and skills included.',
    'features.appearance': 'Appearance',
    'features.appearanceDesc':
      'Six theme modes with six accent colours — tune the light, the warmth and even the ink on the page.',
    'features.ready': 'Ready',
    'features.wip': 'In progress',

    'ai.kicker': 'AI assistant',
    'ai.title': 'One line in, a finished entry out',
    'ai.desc':
      'What happened, how it felt — you do not have to write it whole. AI reshapes it in the tone you pick, and only writes in after you confirm. You can also ask the assistant to look things up, log spending, write a note or record your sleep; every write shows a preview before it is saved.',
    'ai.before': 'You wrote',
    'ai.raw': '10.24 overcast Went to the hospital for the report, doctor said it is fine, bought a sweet potato on the way back.',
    'ai.arrow': 'AI reshapes',
    'ai.after': 'AI wrote',
    'ai.polished':
      'Picked up my health report at the hospital today. The doctor flipped two pages and said everything looked normal, and told me to stop staying up so late. It was overcast and windy when I came out; I bought a roasted sweet potato at the corner and carried its warmth all the way home.',
    'ai.stepsTitle': 'Bring your own model first',
    'ai.step1':
      'Open Settings → Assistant → AI and enter an endpoint and key: OpenAI, DeepSeek, Qwen, or a local Ollama — anything OpenAI-compatible',
    'ai.step2': 'Back in the diary, pick an entry and hit AI compose, then choose a tone',
    'ai.step3': 'Read the result; nothing is written until you confirm',
    'ai.assistantNote':
      'The assistant does more than polish: it can draft a weekly or monthly review from your records, keep separate chats with their own context, take up to three image or text attachments per message, and follow installable skill packs.',
    'ai.keyNote':
      'No AI credits or keys are bundled: the model and its cost stay in your own account, and the key lives only in this device’s settings.',

    'shots.kicker': 'Screenshots',
    'shots.title': 'What it looks like',
    'shots.desc': 'No dashboard theatrics. One day is one sheet; flip it and you are on the day before.',
    'shots.diary': 'Diary: flip by day, slips keep only a summary',
    'shots.health': 'Health: today’s intake and protein',
    'shots.edit': 'Editor: ruled like manuscript paper',
    'shots.diaryAlt': 'Diary page: one slip per day, with date and weekday on top',
    'shots.healthAlt': 'Health page: today’s calorie and protein bars',
    'shots.editAlt': 'Editor page: text written on ruled paper lines',

    'privacy.kicker': 'Privacy',
    'privacy.title': 'Core records stay local; you choose what leaves',
    'privacy.noCloud': 'Core records stay on your device',
    'privacy.noCloudDesc': 'Diary, health, training and spending records stay local. Web push sends only reminder times and categories, never titles or entry text.',
    'privacy.export': 'Export is backup',
    'privacy.exportDesc':
      'Full backups default to ZIP; legacy JSON backups remain importable. Desktop data is also a file you can copy.',
    'privacy.aiTitle': 'AI talks only to the service you pick',
    'privacy.aiDesc':
      'Only the relevant records are sent to your configured model when you use AI compose or ask the assistant. The AI provider handles requests under its own policies.',

    'download.kicker': 'Download',
    'download.title': 'Take a copy home',
    'download.desc':
      '0.26.0 is still an early build. Export a backup before upgrading. LAN sync is still being validated and should not be your only backup; official cloud sync is not available yet. Backups exported before 0.13.1 may contain model names and API keys in plain text; if you shared one or stored it in cloud storage or email, revoke old keys and generate fresh ones.',
    'download.web': 'Web app',
    'download.webMeta': 'Use in your browser · Installable as a PWA',
    'download.webDesc': 'No download needed. Open it in your browser, or add it to your home screen like an app.',
    'download.webCta': 'Open the web app',
    'download.windows': 'Windows installer',
    'download.windowsMeta': 'Windows 10/11 · about 96 MB',
    'download.windowsDesc':
      'Double-click to install, then find it in the Start menu. Desktop data is a SQLite file you can copy anywhere.',
    'download.android': 'Android APK',
    'download.androidMeta': 'Android 10+ · about 62 MB',
    'download.androidDesc':
      'Sideload it — you will need to allow installs from unknown sources. Same interface, data stays on the phone.',
    'download.note': 'The current installers are available from Gitee for users in mainland China. GitHub keeps the full release history and serves as a fallback; download older versions from GitHub.',

    'changelog.kicker': 'Changelog',
    'changelog.title': 'What changed in each version',
    'changelog.back': '← Back to downloads',
    'download.historyLink': 'Previous versions and changelog, each with downloads →',

    'footer.version': 'Version 0.26.0',
    'footer.tagline': 'Core records stay local; AI and web push connect when you choose',
    'footer.admin': 'Admin',
  },
};
