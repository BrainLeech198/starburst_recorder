## 1.0.3 · 2026-12-13

Long AI assistant chats are no longer capped at 60 messages. Conversations move to IndexedDB with a safe startup migration; backups and cloud sync still include the full conversation.

### Improved

- **Continue long chats** — histories over 60 messages remain after reload. Requests still fit the model context window, and device storage remains the practical limit.
- **Storage failure notice** — the assistant asks you to export a backup if a write fails, so unsaved messages are not mistaken for stored ones.

The upgrade migrates messages still present in the old store. Messages already trimmed by an earlier version cannot be recovered.

### Android updates

Version 1.0.3 keeps the package name and signing identity from 1.0.0. It can update 1.0.0, 1.0.1, and 1.0.2 in place while retaining app data. Versions 0.27.0 and earlier should follow the migration notice.

### Downloads

- Windows 10/11: [starburst-recorder-1.0.3-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3-setup.exe) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3-setup.exe)
- Android 10+: [starburst-recorder-1.0.3.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3.apk) (same signing identity as 1.0.0) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3.apk)

## 1.0.0 · 2026-12-13

The full-page assistant uses less space for its controls, leaving more room for the conversation. Common actions remain available, and the health and AI notices now share one compact note. The floating assistant is unchanged.

### Improved

- **A more compact full-page assistant footer** — reduced bottom padding and mode-row spacing, and combined the health and AI notices. Plan mode, reasoning, attachments, record references, skills and send controls remain available.

- **Exercise names follow saved records** — tags, history comparisons, training trends and the assistant use the name shown in the saved record.
- **Cloud service preparation begins** — the roadmap covers the private server, email authentication and restoring data across devices. Cloud sync is still unavailable and records remain on your device.

### Back up before upgrading on Android

Android 1.0.0 is planned to use a new signing key. The replacement cannot be installed over the existing app with the same package name. Keep your existing app and wait for migration instructions. In Me → Settings → Data and backup, select Export data…, keep every section selected, and save a copy of the ZIP outside the app. Keep the encryption passphrase and verify that the backup can be restored in a separate installation before uninstalling.

### Downloads

- Windows 10/11: [starburst-recorder-1.0.0-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.0/starburst-recorder-1.0.0-setup.exe) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.0/starburst-recorder-1.0.0-setup.exe)
- Android 10+: [starburst-recorder-1.0.0.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.0/starburst-recorder-1.0.0.apk) (release-signed) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.0/starburst-recorder-1.0.0.apk)

## 0.27.0 · 2026-12-12

The assistant can now correct records you already saved: move them to another day, check in a schedule occurrence, link a meal, add chat photos, tag foods, or change a single training exercise — and undo any of it.

### New

- **Edit existing records from the assistant** — diaries, stamps, finance entries, intake, sleep and weigh-ins can move to a new date. The confirmation card shows both the original and target date, and an occupied target date is reported as a conflict instead of being overwritten.
- **Targeted training edits** — change sets, weight, RPE or the exercise name by exercise ID without rebuilding the whole session; undo leaves neighbouring exercises untouched.
- **Load modes** — a training set can be marked as weighted, assisted or bodyweight. Assistance weight is kept on the record, but assisted and bodyweight sets only count toward sets and reps, not external load volume. Legacy records are never guessed into a mode.
- **Link intake to a meal** — new or edited intake can reference a meal and is stored with the nutrition snapshot of that moment; later meal changes do not rewrite past intake.
- **Attach chat photos to a record** — append images explicitly picked in the current conversation to an existing diary, stamp, finance entry, food or meal. Only real local attachments are accepted; arbitrary URLs are refused.
- **Food tags** — the assistant can add tags when creating or editing a food, and those tags are searchable afterwards. Omitting tags keeps them, passing an empty list clears them.
- **Schedule check-in** — record text, a photo and the actual check-in time for one specific occurrence without affecting other dates, and undo will not erase check-ins elsewhere.
- **Precise memory edits** — memories with identical text can be edited or deleted one at a time by ID; the legacy text-matching path only works on a unique match.
- **Restore from trash** — record kinds that have a trash can be restored by kind and code; changed or conflicting targets are not reported as restored.
- **Sync entry on the Profile page** — a new entry shows whether the app is in local mode or has sync enabled.

### Improved

- **Keyboard navigation for the Record menu** — arrow keys move, Enter opens, and focus returns to the triggering button on exit.
- **Consistent ordering** — presets, stamps and training now sort identically on desktop SQLite and browser Dexie, and trashed foods merge with the same rule.
- **Export dialog focus** — completing or cancelling an export returns focus to the button that opened it.
- **Update checks** — fixed duplicate registration of the update plugin so one check is not handled several times.

### Fixed

- **A failing sub-page no longer removes navigation** — a render error stays inside the content area; the bottom navigation and back entry remain usable.

### Downloads

- Windows 10/11: [starburst-recorder-0.27.0-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.27.0/starburst-recorder-0.27.0-setup.exe) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.27.0/starburst-recorder-0.27.0-setup.exe)
- Android 10+: [starburst-recorder-0.27.0.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.27.0/starburst-recorder-0.27.0.apk) (release-signed) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.27.0/starburst-recorder-0.27.0.apk)

## 0.26.5 · 2026-12-11

Assistant multi-select is easier to tap, and the full-page conversation and composer have more room.

### Improved

- **More usable multi-select** — the full page and floating assistant now use consistent checkboxes and larger tap targets, with clearer spacing between actions.
- **A wider full-page conversation** — long prompts and replies use more of the available width, and the composer expands with them. The floating assistant keeps its compact size.

### Downloads

- Windows 10/11: [starburst-recorder-0.26.5-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.5/starburst-recorder-0.26.5-setup.exe) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.5/starburst-recorder-0.26.5-setup.exe)
- Android 10+: [starburst-recorder-0.26.5.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.5/starburst-recorder-0.26.5.apk) (release-signed) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.5/starburst-recorder-0.26.5.apk)

## 0.26.3 · 2026-12-11

AI conversations are no longer trimmed at 30 sessions. Existing local sessions, backup restores, and merge imports retain the full session list. Each conversation still keeps its latest 60 messages, and total capacity depends on available device storage.

### Improved

- **Remove the session-count cap** — creating, forking, loading, restoring, and merging conversations no longer delete sessions based on their count. Existing data continues to load during upgrades.

### Downloads

- Windows 10/11: [starburst-recorder-0.26.3-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.3/starburst-recorder-0.26.3-setup.exe) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.3/starburst-recorder-0.26.3-setup.exe)
- Android 10+: [starburst-recorder-0.26.3.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.3/starburst-recorder-0.26.3.apk) (release-signed) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.3/starburst-recorder-0.26.3.apk)

## 0.26.2 · 2026-12-09

AI model forms now protect unsaved input, so accidentally closing an add or edit form will not silently discard the draft.

### Fixed

- **Protect unsaved model settings** — after a change, pressing Esc, selecting Cancel, or using the close button asks before discarding. Choosing to keep editing preserves the current draft.

### Downloads

- Windows 10/11: [starburst-recorder-0.26.2-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.2/starburst-recorder-0.26.2-setup.exe) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.2/starburst-recorder-0.26.2-setup.exe)
- Android 10+: [starburst-recorder-0.26.2.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.2/starburst-recorder-0.26.2.apk) (release-signed) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.2/starburst-recorder-0.26.2.apk)

## 0.26.1 · 2026-12-09

Sleep tracking now includes nighttime wake periods in actual sleep duration and shows sleep stages and awakenings on a timeline.

### Improved

- **Sleep stages and awakenings** — complete stage totals determine total sleep; incomplete totals fall back to time in bed minus known awake time. Cards show stage timelines and wake intervals.
- **AI sleep recognition** — reads awake minutes and visible stage intervals. Chart-estimated intervals are marked for review, and aggregate history is not given a fabricated sequence.

### Downloads

- Windows: [starburst-recorder-0.26.1-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1-setup.exe) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1-setup.exe)
- Android: [starburst-recorder-0.26.1.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1.apk) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1.apk)

## 0.26.0 · 2026-12-08

Training adds reusable templates, recent-workout copies, and 30-day exercise progress. Android backup export shows file-writing progress. The Windows LAN server now displays connection QR codes and copyable addresses for Android clients.

### New

- **Training templates and progress** — save common workouts, reuse movements and sets, review 30-day exercise trends, and compare with the previous session. Personal movement tags keep older records linked to the same exercise.
- **Reuse a recent workout** — start with the last session and edit it before saving.
- **Quick LAN connection** — Windows shows a QR code for each server address and lets you copy it. Android scanning fills in the address; certificate fingerprint verification and one-time pairing are still required.

### Improved

- **Android backup progress** — after you choose a save location, the app shows the written file size and reports completion, cancellation, or failure. ZIP remains the default, and older JSON backups are still importable.

### Availability

- **Sync is still being validated** — LAN pairing, upload, and restore need two-device verification, so do not rely on it as your only backup. The official cloud service is not open; records are not automatically uploaded there.

### Downloads

- Windows 10/11: [starburst-recorder-0.26.0-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.0/starburst-recorder-0.26.0-setup.exe) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.0/starburst-recorder-0.26.0-setup.exe)
- Android 10+: [starburst-recorder-0.26.0.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.0/starburst-recorder-0.26.0.apk) (release-signed) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.0/starburst-recorder-0.26.0.apk)

## 0.25.1 · 2026-12-05

Creating a diary, opening searched notes, setting weekly schedules, and using the floating assistant now behave more predictably.

### Improved

- **First diary save** — saving a new diary creates a record for the date being edited and keeps it open for further edits. “Save as” still lets you choose another date.
- **Search notes** — selecting a note result opens the Notes tab for its date.
- **Weekly schedule defaults** — a new weekly task selects the weekday of its start date. Once you choose weekdays manually, changing the date keeps your selection.
- **Floating assistant placement** — after scrolling or content changes, the assistant moves within the visible area to avoid buttons, links, and input controls.

### Downloads

- Windows 10/11: [starburst-recorder-0.25.1-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.25.1/starburst-recorder-0.25.1-setup.exe) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.25.1/starburst-recorder-0.25.1-setup.exe)
- Android 10+: [starburst-recorder-0.25.1.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.25.1/starburst-recorder-0.25.1.apk) (release-signed) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.25.1/starburst-recorder-0.25.1.apk)

## 0.25.0 · 2026-12-05

Merge import now lets you choose backup records one by one, with clearer backup progress and outcomes. Sleep recognition accepts multiple screenshots, and Windows gains common tray shortcuts.

### New

- **Choose records during merge import** — review each record in the backup. Import or skip records that exist only in the backup; for conflicts, keep the local record or use the backup version. Choices affect only the selected records; preferences remain handled by their existing section-level import.
- **Multi-image sleep recognition** — select up to three screenshots to read complementary details from one night. Review the prefilled result before saving. Images are sent only to your configured AI service and are not stored in the sleep record.
- **Windows tray shortcuts** — open today's checklist, make a quick entry, export or merge a backup, and toggle startup at sign-in from the tray menu. Labels follow the app language.

### Improved

- **Import and export feedback** — see the current processing stage and clear completion, cancellation or failure results for full backups and record exports.

### Downloads

- Windows 10/11: [starburst-recorder-0.25.0-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.25.0/starburst-recorder-0.25.0-setup.exe)
- Android 10+: [starburst-recorder-0.25.0.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.25.0/starburst-recorder-0.25.0.apk) (release-signed)

## 0.24.1 · 2026-12-05

Backups now default to compressed ZIP archives to reduce Android export memory use; TDEE estimates now prioritize recent records.

### Improved

- **ZIP backups** — full backups and pre-import snapshots now use ZIP; images are stored separately and checked for integrity, and Android writes the archive in chunks. The new version still imports legacy JSON backups.
- **Large exports** — backups are generated and written incrementally, avoiding simultaneous full JSON, Base64 and archive copies in phone memory.
- **TDEE estimates** — the latest 30 days carry 90% of the estimate; the prior 90 days contribute up to 10%. Estimates stay hidden when recent samples are insufficient.

### Downloads

- Windows 10/11: [starburst-recorder-0.24.1-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.24.1/starburst-recorder-0.24.1-setup.exe)
- Android 10+: [starburst-recorder-0.24.1.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.24.1/starburst-recorder-0.24.1.apk) (release-signed)

## 0.24.0 · 2026-12-05

AI-assisted filling for sleep and body records, sleep stage tracking, multi-photo support for expenses and check-ins, and an in-app download page.

### New

- **AI-assisted sleep records** — on the sleep form, type a sentence or upload a screenshot (e.g. "Asleep 23:10, woke 7:07, 1h59m deep sleep, woke once") and AI pre-fills bedtime, wake time, stages and night wakings; review before saving. Requires a configured AI model; nothing is written until you save.
- **AI-assisted weight and measurements** — a single sentence on the weight or body-measurement page lets AI extract weight, circumference and body-fat numbers into the form; anything it couldn't read is reported clearly.
- **Sleep stages** — sleep records now store deep, light and REM minutes, each optional; Android Health Connect import brings stage data along.
- **Multiple photos** — expense receipts and schedule check-ins accept up to 9 images; existing single-photo records migrate automatically and backups carry every image.
- **In-app download page** — "My" gains a "Download App" page (plus a home hint) linking to the latest Android APK and Windows installer. iPhone and iPad keep using the web version.

### Improved

- **More reliable health import** — sleep import reads newest-first so recent nights are never dropped when sample limits are hit; historical-read permission is requested during setup; devices without Health Connect get a clear message instead of silence; stages stay blank rather than zero when the source has no stage data.

### Downloads

- Windows 10/11: [starburst-recorder-0.24.0-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.24.0/starburst-recorder-0.24.0-setup.exe)
- Android 10+: [starburst-recorder-0.24.0.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.24.0/starburst-recorder-0.24.0.apk) (release-signed)

## 0.23.17 · 2026-11-29

Meal intake cards now show servings based on the current food library recipe, and meal entries can be resized by serving count.

### Improved

- **View and edit meal servings** — one serving is the total grams in the current meal recipe; cards show the logged count, and editing it scales all components and recalculates nutrition. Historical counts use the updated recipe if it changes.
- **Clear scope** — servings appear only for library-linked meals with a valid recipe; manual food entries remain editable by grams, while mixed meals and meals without a matching recipe remain editable by components.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.17-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.17/starburst-recorder-0.23.17-setup.exe)
- Android 10+: [starburst-recorder-0.23.17.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.17/starburst-recorder-0.23.17.apk) (release-signed)

## 0.23.16 · 2026-11-29

Intake cards show servings based on the food library's standard portion, and entries can be edited by serving count. This release also fixes food thumbnail display on Android and web.

### Added and fixed

- **View and edit by servings** — library-linked foods with a standard serving show the recorded serving count; changing it updates grams and nutrition values. Manual entries and meals remain editable by grams or components.
- **Restore food thumbnails** — fixes food list thumbnails appearing as gray placeholders or disappearing on Android and web.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.16-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.16/starburst-recorder-0.23.16-setup.exe)
- Android 10+: [starburst-recorder-0.23.16.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.16/starburst-recorder-0.23.16.apk) (release-signed)

## 0.23.15 · 2026-11-23

The intake food library now has a Common tab that surfaces frequently logged foods and meals for quicker selection.

### Added

- **Find common foods and meals** — switch between Foods, Meals, and Common; common items are sorted by usage count, with recent use breaking ties.
- **Continue recording as usual** — common items are derived from non-deleted intake history, with no separate favorites data; search and serving entry keep their existing flow.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.15-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.15/starburst-recorder-0.23.15-setup.exe)
- Android 10+: [starburst-recorder-0.23.15.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.15/starburst-recorder-0.23.15.apk) (release-signed)

## 0.23.14 · 2026-11-23

Weight trends now plot recorded readings directly, and range switching is restored. The intake card can share a daily summary image and request an AI nutrition review with a next-meal idea.

### Added and fixed

- **Check recorded weights** — the chart and statistics use the saved readings without smoothing or removing spikes; the detail page switches between 7, 30, and 90 days.
- **Share a daily intake summary** — save an image on this device with the day’s food entries, calories, and macronutrient totals.
- **Get practical food guidance** — request a concise review and next-meal suggestion based on that day’s intake and targets. An AI model must be configured, and the user starts the request.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.14-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.14/starburst-recorder-0.23.14-setup.exe)
- Android 10+: [starburst-recorder-0.23.14.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.14/starburst-recorder-0.23.14.apk) (release-signed)

## 0.23.13 · 2026-11-23

Intake-linked spending now uses the actual amount entered, regardless of the number of servings.

### Improvements

- **Record the actual total** — the amount is recorded as entered, rounded to cents, without multiplying by food or meal servings.
- **Clarify the optional field** — it now asks for this entry's actual spending; leaving it empty still logs only the intake.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.13-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.13/starburst-recorder-0.23.13-setup.exe)
- Android 10+: [starburst-recorder-0.23.13.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.13/starburst-recorder-0.23.13.apk) (release-signed)

## 0.23.12 · 2026-11-23

Weight trends now use real calendar spacing, and today’s reading is included consistently in the daily average and overview. Range buttons are easier to tap on phones.

### Improvements

- **Follow real dates** — gaps between weigh-ins are reflected on the horizontal axis, date labels align with the chart, and full history remains horizontally scrollable.
- **Keep today’s data consistent** — today’s reading contributes to its seven-day average and the trend overview; raw dots still show the recorded weight.
- **Easier range switching** — 7/30/90-day buttons have larger touch targets and wrap on narrow screens.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.12-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.12/starburst-recorder-0.23.12-setup.exe)
- Android 10+: [starburst-recorder-0.23.12.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.12/starburst-recorder-0.23.12.apk) (release-signed)

## 0.23.11 · 2026-11-23

The weight chart now shows each recorded value alongside its seven-day smoothed trend. Browse the full history horizontally and select a date to compare the reading with its trend average.

### Improvements

- **See readings and trend separately** — every weigh-in appears as its own point, while the seven-day smoothed values remain as a clearly labeled line.
- **Browse the full history** — the detail chart expands by date and scrolls horizontally for longer records.
- **Check a selected date** — selection shows both the recorded weight and seven-day average. Isolated spikes remain visible and are marked when excluded from smoothing.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.11-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.11/starburst-recorder-0.23.11-setup.exe)
- Android 10+: [starburst-recorder-0.23.11.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.11/starburst-recorder-0.23.11.apk) (release-signed)

## 0.23.10 · 2026-11-22

The assistant now reports search coverage and uses consistent meal nutrition. Food and meal action cards show details for review and edits before confirmation; multi-select export is clearer in the floating assistant.

### Improvements

- **Complete search and categories** — search foods by name or tag, with totals, page numbers, and a clear next-page status. Continue to the last page when you need a complete list.
- **Consistent nutrition values** — foods keep the precision stored in the library, and meals use the same ingredient calculation as the health page. Missing ingredients are marked as incomplete; estimates and inferences are identified.
- **Review before writing** — food and meal cards show ingredients, amounts, and nutrition; modification cards list each changed value before and after. Supported pending drafts can be edited in place. If catalog details cannot load, retry; confirmation stays disabled until they are available.
- **Export selected messages** — the floating assistant’s multi-select bar has a clearer export button. Choose the format, message range, and whether to include tool traces and action cards.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.10-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.10/starburst-recorder-0.23.10-setup.exe)
- Android 10+: [starburst-recorder-0.23.10.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.10/starburst-recorder-0.23.10.apk) (release-signed)

## 0.23.9 · 2026-11-22

Everyday amounts remain visible in recent trends when a large transaction appears; category breakdowns now include an income pie chart.

### What's new

- **Clearer everyday trends** — large income or expense values compress the scale while regular amounts remain visible. Selecting a week still shows its original amounts.
- **Income category breakdown** — switch between income and expense, then view either a pie chart or progress bars. Each share is calculated within the selected direction.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.9-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.9/starburst-recorder-0.23.9-setup.exe)
- Android 10+: [starburst-recorder-0.23.9.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.9/starburst-recorder-0.23.9.apk) (release-signed)

## 0.23.8 · 2026-11-22

Food calories stand out in the library; changing an intake portion recalculates nutrition, and the food picker stays interactive while photos load.

### Improvements

- **Show calories per serving** — food cards calculate calories from the configured serving, or clearly show the per-100 g value when no serving is set. Meal cards highlight calories for the saved recipe as one serving.
- **Recalculate edited portions** — changing grams on a regular intake updates untouched nutrition values in proportion to the original entry and the daily calorie total; manually edited fields stay as entered.
- **Keep the picker responsive** — photo placeholders in the intake food library can be clicked while images are loading, so the interface does not wait for photo reads.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.8-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.8/starburst-recorder-0.23.8-setup.exe)
- Android 10+: [starburst-recorder-0.23.8.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.8/starburst-recorder-0.23.8.apk) (release-signed)

## 0.23.7 · 2026-11-22

Fixes Android weigh reminders that were not being scheduled reliably.

### Fixes

- **Sync weigh reminders automatically** — reminders are resynced at app launch, when the weigh day or time changes, and when returning from system settings. The app requests notification permission when you first set a reminder.
- **Show exact-alarm status** — a reminder is still scheduled when exact alarms are unavailable, with a note that delivery may be delayed and a shortcut to system settings.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.7-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.7/starburst-recorder-0.23.7-setup.exe)
- Android 10+: [starburst-recorder-0.23.7.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.7/starburst-recorder-0.23.7.apk) (release-signed)

## 0.23.6 · 2026-11-22

Fixes the weight trend chart not reflecting recent readings.

### Fixes

- **Show the latest reading** — today's weight now contributes to the 7-day trend average. Earlier readings alone no longer hide the newest reading before later entries can confirm an isolated change.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.6-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.6/starburst-recorder-0.23.6-setup.exe)
- Android 10+: [starburst-recorder-0.23.6.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.6/starburst-recorder-0.23.6.apk) (release-signed)

## 0.23.5 · 2026-11-22

Fixes the black window after updating the Windows app; existing local data stays in its current location.

### Fixes

- **Windows startup screen** — the installer now includes the app page and JavaScript resources. Existing records and AI settings remain in the same local user data folder.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.5-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.5/starburst-recorder-0.23.5-setup.exe)
- Android 10+: [starburst-recorder-0.23.5.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.5/starburst-recorder-0.23.5.apk) (release-signed)

## 0.23.4 · 2026-11-22

Record cards now include a QR code to the official download page, where recipients can choose the web app, Windows installer, or Android app.

### Improvements

- **Add a download QR to record cards** — the QR in the lower-right corner opens the official download page and contains only its URL; the share QR in the dialog still imports records.

### Downloads

- Windows 10/11: **The v0.23.4 Windows installer can open to a black window. Use v0.23.5 instead.** [Download the fix](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.5/starburst-recorder-0.23.5-setup.exe)
- Android 10+: [starburst-recorder-0.23.4.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.4/starburst-recorder-0.23.4.apk) (release-signed)

## 0.23.3 · 2026-11-21

Today’s weight now appears in the trend chart. The detail page opens with all retained readings, supports horizontal browsing, and includes a weight overview.

### Improvements

- **Show today’s reading** — weights entered on the health home or trend detail page appear in the chart right away. Older profiles with a current weight but no matching history entry also show that reading.
- **Browse the full weight history** — the detail page opens with all retained readings, with 7-, 30-, and 90-day views available. Swipe horizontally through the chart and review the latest weight, overall change, weekly change, and average range below.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.3-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.3/starburst-recorder-0.23.3-setup.exe)
- Android 10+: [starburst-recorder-0.23.3.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.3/starburst-recorder-0.23.3.apk) (release-signed)
## 0.23.2 · 2026-11-21

Schedules now support multiple weekly, monthly, and yearly repeat dates, with desktop, Android, and enabled web push reminders honoring the start and end dates.

### What's new

- **Choose multiple repeat dates** — select any weekdays, days 1–31 of the month, or several month/day dates each year. Dates a month does not have are skipped; February 29 occurs only in leap years. Rules run from the start date through the end date.
- **Apply reminders to more dates** — desktop notifications work while the app is open; Android schedules system notifications after permission is granted, including one-off schedules. For a closed web app, enable push on the Reminder settings page.
- **Keep rules in sync** — schedule backups and AI schedule creation or edits preserve the selected repeat dates.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.2-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.2/starburst-recorder-0.23.2-setup.exe)
- Android 10+: [starburst-recorder-0.23.2.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.2/starburst-recorder-0.23.2.apk) (release-signed)

## 0.23.1 · 2026-11-21

Bring health goals and health insights together under one entry, with goal management and a 30-day overview on one page.

### What's new

- **One health analysis entry** — move it beside Body Measurements on the health home; manage goals and review the last 30 days on the same page.
- **Keep old goal bookmarks working** — the previous `/health/goals` address opens the combined health analysis page.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.1-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.1/starburst-recorder-0.23.1-setup.exe)
- Android 10+: [starburst-recorder-0.23.1.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.1/starburst-recorder-0.23.1.apk) (release-signed)

## 0.23.0 · 2026-11-21

Check-ins are editable, health trends use more consistent rules, and the built-in assistant can load an app guide when it needs one.

### What's new

- **Edit check-in history** — change the note, photo, and recorded time for a daily check-in. Recurring tasks appear only on dates when they are active, keeping past schedules clear.
- **Align health trends** — exclude today, filter weight spikes supported by nearby readings, and use a 7-day rolling average. Hide derived TDEE when samples are insufficient or the estimate falls below the BMR safety floor; interval and weekly trends share one method.
- **Give the assistant app knowledge** — a built-in guide covers main screens, key rules, reminder differences across platforms, and code entry points. It loads when relevant and does not automatically read personal records.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.0-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.0/starburst-recorder-0.23.0-setup.exe)
- Android 10+: [starburst-recorder-0.23.0.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.0/starburst-recorder-0.23.0.apk) (release-signed)

## 0.22.1 · 2026-11-20

The home switch is easier to find, narrow and wide layouts feel more balanced, and the floating assistant stays clear of bottom navigation.

### What's new

- **Make the view switch clear** — move Home and Today’s checklist to the upper-left of the content area, with a clear selected state and keyboard support.
- **Give the first screen more room** — refine the top spacing and card gaps; keep the switch and menu apart on narrow screens.
- **Keep the assistant clear of navigation** — the floating assistant stays above mobile bottom navigation, including when it tucks to an edge.
- **Make empty-state actions useful** — image import and AI compose open setup guidance when AI is unconfigured; hide batch actions when there are no records, and remove the search hint about tags that are not shown.

### Downloads

- Windows 10/11: [starburst-recorder-0.22.1-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.22.1/starburst-recorder-0.22.1-setup.exe)
- Android 10+: [starburst-recorder-0.22.1.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.22.1/starburst-recorder-0.22.1.apk) (release-signed)

## 0.22.0 · 2026-11-20

Home now separates the four-card landing view from today's checklist, with clearer schedule, reminder-permission, and update flows.

### What's new

- **Separate home from today's checklist** — the home tab keeps the brand and four entry cards, while the checklist has its own view. The top-right menu stays available.
- **Show dates by schedule type** — one-time tasks ask for a date; recurring tasks hide the start-date field and ask for an end date. Check-ins show seven-character hexadecimal codes that are included in backups.
- **Make reminder permissions clearer** — Android can request notification permission and sync local reminders from Settings. Windows can start hidden at sign-in so desktop reminders keep running.
- **Open the update flow after a new version is found** — manual checks now open the update dialog with download-source options.
- **Trim the website** — remove repeated sections and clarify what stays local and what goes to AI services or web reminders.

### Downloads

- Windows 10/11: [starburst-recorder-0.22.0-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.22.0/starburst-recorder-0.22.0-setup.exe)
- Android 10+: [starburst-recorder-0.22.0.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.22.0/starburst-recorder-0.22.0.apk) (release-signed)

## 0.21.5 · 2026-11-20

Diary drafts created from a day view save to that date and return there; empty workout forms now say what to add.

### What's new

- **Save a day-view diary directly** — save the draft to the selected date and return to that day. The dialog and success message make the destination clear; regular “Save as” still lets you choose a date.
- **Make workout validation specific** — pick mode asks for an exercise, duration, or note; quick cardio asks for duration or distance. Screen readers announce dynamic errors.

### Downloads

- Windows 10/11: [starburst-recorder-0.21.5-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.5/starburst-recorder-0.21.5-setup.exe)
- Android 10+: [starburst-recorder-0.21.5.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.5/starburst-recorder-0.21.5.apk) (release-signed)

## 0.21.4 · 2026-11-20

Open check-ins and their history from anywhere on a schedule card. Postcards preserve each photo's full proportions, and recurring plans show their start and end dates.

### What's new

- **Tap anywhere on a schedule card to check in** — the card body and checkbox open the same record form, with daily history and exact times.
- **Keep precise check-in times** — new check-ins save Unix millisecond timestamps, and editing does not reset the original time. Older records without a real timestamp are marked as unavailable.
- **Show recurring schedule dates** — the form labels the start date, and the management list hides plans after their end date. The end date itself remains active; older plans without an end date keep their existing behavior.
- **Keep postcard photos uncropped** — photos retain their original aspect ratio, and the postcard canvas grows to fit their height.

### Downloads

- Windows 10/11: [starburst-recorder-0.21.4-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.4/starburst-recorder-0.21.4-setup.exe)
- Android 10+: [starburst-recorder-0.21.4.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.4/starburst-recorder-0.21.4.apk) (release-signed)

## 0.21.3 · 2026-11-19

Workout duration fields now clearly state that values are in minutes.

### Improvements

- **Workout duration unit** — quick entry, session duration, and exercise duration fields now say “min.” Existing values and save behavior are unchanged.

### Downloads

- Windows 10/11: [starburst-recorder-0.21.3-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.3/starburst-recorder-0.21.3-setup.exe)
- Android 10+: [starburst-recorder-0.21.3.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.3/starburst-recorder-0.21.3.apk) (release-signed)

## 0.21.2 · 2026-11-19

Keep the home checklist compact and put scan and share-code import in one top-right menu.

### What's new

- **A shorter home checklist** — show the first three tasks by default, with controls to expand or collapse the rest.
- **Share actions in one place** — tap the top-right menu to scan a QR code or import a share code.

### Downloads

- Windows 10/11: [starburst-recorder-0.21.2-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.2/starburst-recorder-0.21.2-setup.exe)
- Android 10+: [starburst-recorder-0.21.2.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.2/starburst-recorder-0.21.2.apk) (release-signed)

## 0.21.1 · 2026-11-19

Save a new record from a day page and return to the date you were viewing.

### What's new

- **Return to the selected day after adding a record** — diary, finance, intake, sleep, training, and schedule saves return to the original date, where the new record appears in the timeline.
- **Cancel stays in place** — closing or cancelling an editor does not trigger the post-save navigation.

### Downloads

- Windows 10/11: [starburst-recorder-0.21.1-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.1/starburst-recorder-0.21.1-setup.exe)
- Android 10+: [starburst-recorder-0.21.1.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.1/starburst-recorder-0.21.1.apk) (release-signed)

## 0.21.0 · 2026-11-19

Gather daily accomplishments into a checklist and postcard, and make shareable cards for training and monthly reviews too.

### What's new

- **Set end dates for recurring schedules** — the end date remains active for check-ins; reminders stop afterward, and Android stops rescheduling them.
- **Today’s home checklist** — see and complete today’s tasks, add a note or photo, revisit past dates, and create a daily postcard.
- **Postcards for more records** — preview and save themed cards for training, monthly reviews, diaries, moments, foods, meals, intake, and finance. Monthly sleep and finance details stay off the image until selected.
- **Dismiss the home brand area** — tap the Starburst mark once to hide the masthead while keeping the checklist and feature links. This preference is included in settings backups.

### Downloads

- Windows 10/11: [starburst-recorder-0.21.0-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.0/starburst-recorder-0.21.0-setup.exe)
- Android 10+: [starburst-recorder-0.21.0.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.0/starburst-recorder-0.21.0.apk) (release-signed)

## 0.20.0 · 2026-11-18

Backups can encrypt selected sections, and individual AI model configurations can be shared.

### What's new

- **Choose backup encryption by section** — AI keys and other user data are separate options, and plaintext export remains available. Skipping the passphrase during import still restores unencrypted sections. Forgotten passphrases cannot recover encrypted contents.
- **Back up AI models separately** — API keys can be encrypted independently; skipping their unlock does not block other unencrypted sections.
- **Share one AI model** — create a QR code, copy a share code, or save a share file. Choose whether to encrypt the API key; recipients can preview the configuration before adding it.

### Downloads

- Windows 10/11: [starburst-recorder-0.20.0-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.20.0/starburst-recorder-0.20.0-setup.exe)
- Android 10+: [starburst-recorder-0.20.0.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.20.0/starburst-recorder-0.20.0.apk) (release-signed)

## 0.19.2 · 2026-11-15

Add direct training navigation from home and simplify the workout page and set form.

### What's new

- **Open training from home** — the training card is now on the home page and adapts to narrow screens.
- **Common training actions are at the top** — add, copy, templates, batch actions, trash, plans, and import are easier to find.
- **A simpler set form** — reps and load stay in the main area; rest time and RPE are grouped under expandable optional fields.

### Downloads

- Windows 10/11: [starburst-recorder-0.19.2-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.2/starburst-recorder-0.19.2-setup.exe)
- Android 10+: [starburst-recorder-0.19.2.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.2/starburst-recorder-0.19.2.apk) (release-signed)

## 0.19.1 · 2026-11-13

Health adds multi-point body measurements and a 30-day data summary. Sleep charts span 48 hours and use recorded sleep factors for color. Training becomes a dedicated area with progress, weekly reviews, reusable templates, goals, and user-triggered AI feedback.

### What's new

- **48-hour sleep timeline** — runs from 00:00 the day before through 00:00 after the wake-date record. Color reflects sleep duration and bedtime, plus wake events and subjective quality when recorded.
- **More body measurements** — record waist, abdomen, chest, limb and neck measurements, or measured body fat, by date. Compare measurement trends alongside weight; waist-to-height ratio is labeled as a screening reference.
- **A dedicated training area** — review recent exercise trends and weekly coverage, reuse a recent session or save a template, set your own goals, and compare a saved exercise with its history.
- **Health summaries and AI training feedback** — review derived indicators from the last 30 days. AI feedback runs only when requested and uses only the selected week's training records.
- **Records stay honest** — missing times, loads, and goals are not turned into defaults or fictional volume. Body measurements and training templates are included in health backup and restore.

### Downloads

- Windows 10/11: [starburst-recorder-0.19.1-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.1/starburst-recorder-0.19.1-setup.exe)
- Android 10+: [starburst-recorder-0.19.1.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.1/starburst-recorder-0.19.1.apk) (release-signed)

## 0.19.0 · 2026-11-13

Adds waist measurements and trends, AI health report previews, and improvements to training navigation and meal intake records.

### What's new

- **Waist measurements and trends** — records are stored by date and included in health backup and restore.
- **Dedicated training area** — training has its own entry point; unset weekly goals and missing load data no longer appear as invented progress or volume.
- **Clearer meal records** — multiple foods added together become one meal while preserving each item's grams and nutrition snapshot; an omitted time stays blank.
- **AI health report previews** — choose a date for daily or weekly reports and review the data preview before editing.

### Downloads

- Windows 10/11: [`starburst-recorder-0.19.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.0/starburst-recorder-0.19.0-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.19.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.0/starburst-recorder-0.19.0.apk) (~62 MB, release-signed)

## 0.18.2 · 2026-11-13

Manual update checks now refresh release information and replace stale results.

### What's new

- **Update checks refresh their result** — even after startup found an update, a manual check requests the release source again; if no update exists, the stale prompt is cleared.

### Downloads

- Windows 10/11: [`starburst-recorder-0.18.2-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.18.2/starburst-recorder-0.18.2-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.18.2.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.18.2/starburst-recorder-0.18.2.apk) (~62 MB, release-signed)

## 0.18.1 · 2026-11-13

Intake progress segments now use macro grams; empty photo thumbnails are hidden.

### What's new

- **Intake progress uses gram shares** — the full bar still represents calories, while its colors show the gram proportions of protein, carbs, and fat.
- **No empty photo thumbnails** — food and meal rows no longer reserve blank image space when no photo is available.

### Downloads

- Windows 10/11: [`starburst-recorder-0.18.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.18.1/starburst-recorder-0.18.1-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.18.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.18.1/starburst-recorder-0.18.1.apk) (~62 MB, release-signed)

## 0.18.0 · 2026-11-13

Assistant runs continue across conversation switches, with changes to review; finance and health records are clearer too.

### What's new

- **Assistant runs are queued per conversation and continue when you switch pages** — up to 10 queued messages per conversation; action cards show before and after values and can be edited before execution. Runs do not resume after closing the app or refreshing the web app.
- **Long conversations fit the model context window better** — older messages are trimmed first, keeping recent context.
- **Intake supports serving counts** — enter portions for foods with a saved serving size; linked expenses multiply the unit price by portions. Macro charts use each nutrient's share of macro energy.
- **Sleep timelines align overnight sleep with the wake date** — colors provide a visual cue based on personal targets and recorded metrics.
- **Finance trends are easier to compare** — shorter date labels, compressed scale for extreme values, and a separately scrollable entry form on small screens.

### Downloads

- Windows 10/11: [`starburst-recorder-0.18.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.18.0/starburst-recorder-0.18.0-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.18.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.18.0/starburst-recorder-0.18.0.apk) (~62 MB, release-signed)

## 0.17.4 · 2026-11-11

Calendar review fixes, separate AI model backups and finance trends

### What's new

- **Calendar AI reviews cover complete months and years** — fixes end-of-period comparisons and uses days with intake records for annual average calories.
- **AI models are a separate backup section** — choose model settings independently for export or restore; older formats migrate automatically, and passphrases are requested only for selected model sections containing keys.
- **Weekly and monthly finance views use two line series** — compare income and expenses on the same timeline.
- **The website now opens the web app directly and adds mobile navigation** — the download entry remains on the home screen.

### Downloads

- Windows 10/11: [`starburst-recorder-0.17.4-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.4/starburst-recorder-0.17.4-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.17.4.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.4/starburst-recorder-0.17.4.apk) (~62 MB, release-signed)

## 0.17.3 · 2026-11-11

Choose whether food library edits update intake history

### What's new

- **Choose the scope when editing a food** — update the library only, or also sync historical intakes that reference it. Meal intake snapshots recalculate the matching component and totals using their original grams.

### Downloads

- Windows 10/11: [`starburst-recorder-0.17.3-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.3/starburst-recorder-0.17.3-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.17.3.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.3/starburst-recorder-0.17.3.apk) (~62 MB, release-signed)

## 0.17.2 · 2026-11-11

Illustrated placeholders for records without photos

### What's new

- **Neater list thumbnails** — finance entries, intake history, and food or meal rows now show matching illustrations when no photo is available. Real photos still load on demand and remain previewable.

### Downloads

- Windows 10/11: [`starburst-recorder-0.17.2-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.2/starburst-recorder-0.17.2-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.17.2.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.2/starburst-recorder-0.17.2.apk) (~62 MB, release-signed)

## 0.17.1 · 2026-11-09

Faster lists for photo-heavy records

### What's new

- **Easier food browsing and intake picking** — the food library supports name search and tag filters; intake food and meal pickers sort by name or date added in either direction. Lists load in batches, with thumbnails fetched on demand.
- **Lighter diary, note and finance browsing** — date changes, archives, search and week/month reviews read summaries first; photos load only when shown or opened.
- **Fewer whole-library image reads** — AI reports, references, confirmed assistant actions, sleep batch lists and record imports read only the needed summaries or records. Explicit photo viewing and full backups still include the originals.

### Downloads

- Windows 10/11: [`starburst-recorder-0.17.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.1/starburst-recorder-0.17.1-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.17.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.1/starburst-recorder-0.17.1.apk) (~62 MB, release-signed)

## 0.17.0 · 2026-11-06

Feedback follow-up, food sorting and spending chart choices

### What's new

- **Follow up on feedback** — view this installation's submitted feedback, status and developer replies. Each installation can submit up to three items every seven days. Clearing browser data or reinstalling disconnects access to the old installation's history.
- **A feedback workspace for administrators** — switch between notices, subscribers and feedback; update feedback status and write a reply visible in the app. Older feedback without an installation ID remains viewable but cannot be replied to.
- **Sort foods and meal choices** — sort by name or date added, in either ascending or descending order.
- **Switch spending breakdown charts** — view category shares as a pie chart or the existing progress bars.
- **Clearer email configuration status** — the admin page lists missing setting names without exposing secret values.

### Downloads

- Windows 10/11: [`starburst-recorder-0.17.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.0/starburst-recorder-0.17.0-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.17.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.17.0/starburst-recorder-0.17.0.apk) (~62 MB, release-signed)

## 0.16.1 · 2026-11-05

AI-generated content is labelled at the source, and image storage is now per module

### What's new

- **A short note next to everything AI writes** — all AI entry points share one wording: content is generated by AI and may be wrong. Health estimates say they cannot replace a doctor or dietitian, image recognition asks you to check against the original, the assistant warns that it changes records when asked, and the model settings page notes that chats and images go to the provider you configured.
- **Choose image storage per module** — pick the all-modules setting first, then let Diary, Health and Finance each follow it or override it with compressed / original. Keep diary photos sharp while receipts stay small; no more all-or-nothing.
- **Original mode no longer crops** — once Health or Finance is set to original, photos are saved as-is instead of being cropped to a square, so nothing gets cut off a receipt.
- **Per-module choices travel with your backup** — the three new keys are in the backup whitelist, so restoring on another device keeps them.

### Downloads

- Windows 10/11: [`starburst-recorder-0.16.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.16.1/starburst-recorder-0.16.1-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.16.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.16.1/starburst-recorder-0.16.1.apk) (~62 MB, release-signed)

## 0.16.0 · 2026-11-04

A simpler care-mode home, with smoother record navigation and sharing

### What's new

- **A simpler home for care mode** — Diary, Health, Finance and Calendar become four large entry points; font scaling can be enabled independently from the other care options.
- **Cycle through record areas** — tap “Records” to move through Diary, Health, Finance and Calendar; the Finance view first collapses its open submenu.
- **Clearer sharing cards and QR scans** — QR codes have a wider quiet zone, image scans retry at original resolution, and record cards show the date with a clearer body layout.
- **Accurate loading states** — Review and Schedule show placeholders until data loads instead of briefly reporting empty results.
- **Refined control feedback** — buttons, switches and checkmarks respond subtly while respecting system and app reduced-motion settings.

### Downloads

- Windows 10/11: [`starburst-recorder-0.16.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.16.0/starburst-recorder-0.16.0-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.16.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.16.0/starburst-recorder-0.16.0.apk) (~62 MB, release-signed)

## 0.15.1 · 2026-11-04

Announcements now have an explicit receipt confirmation

### What's new

- **Acknowledge receipt** — tap the button and this device remembers the notice, so it no longer pops up on later launches.
- **Closing only postpones it** — closing, pressing Esc or tapping the backdrop does not acknowledge the notice; it appears again on the next launch, with urgent notices shown first.
- **Receipts stay local** — acknowledgements are not uploaded or included in backups. An unacknowledged notice appears again on another device.

### Downloads

- Windows 10/11: [`starburst-recorder-0.15.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.15.1/starburst-recorder-0.15.1-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.15.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.15.1/starburst-recorder-0.15.1.apk) (~62 MB, release-signed)

## 0.15.0 · 2026-11-04

Assistant replies stream in real time, with announcement and cross-platform channel fixes

### What's new

- **Assistant replies appear as they are generated** — see the response build in real time and stop it when needed.
- **Announcements appear on launch** — the app surfaces unread notices; the notice list distinguishes a load failure from an empty list and offers retry.
- **Announcement, subscription registration and feedback requests are repaired** — web, Windows and Android use the same official channel endpoint, reducing cross-origin and mobile network failures. Subscription email delivery is not enabled yet, so no subscription emails are sent.

### Downloads

- Windows 10/11: [`starburst-recorder-0.15.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.15.0/starburst-recorder-0.15.0-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.15.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.15.0/starburst-recorder-0.15.0.apk) (~62 MB, release-signed)

## 0.14.1 · 2026-11-04

Health trend estimates and everyday controls improved

### What's new

- **More reliable weight trend estimates** — use the current 30/90-day range, a regression over multiple weigh-ins and the average of logged intake days. Insufficient samples are explained, with intake days and weigh-ins shown.
- **Clearer image recognition entry** — “Recognize diary from image” is in the Tools menu, while “Add image” stays under Insert.
- **Keyboard accessible dropdowns** — use the arrow keys, Home/End and Esc to navigate and close menus.
- **Clearer AI tone and training filters** — tone choices expose the selected state, and exercise type and target area filters have descriptive accessible names.

### Downloads

- Windows 10/11: [`starburst-recorder-0.14.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.14.1/starburst-recorder-0.14.1-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.14.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.14.1/starburst-recorder-0.14.1.apk) (~62 MB, release-signed)

## 0.14.0 · 2026-11-03

Official announcements, email subscriptions and feedback for every platform — plus shareable records and clearer assistant tools

### What's new

- **Official announcements in the app** — a top banner and a full list under Me → Announcements. Urgent notices stay marked and keep reminding you until handled.
- **Email subscriptions and feedback** — subscribe to the official channel or send feedback without creating an account; unsubscribe removes the address.
- **More records can be shared by QR** — share a diary, note, intake or single finance entry. Save a QR as an image or scan one from a photo; the home page has one scan entry, and imports show a preview first.
- **Clear all data** — permanently remove records, assistant chats and backed-up preferences, including model/API key settings, memories and skills. The confirmation lists the scope; local key files and cache are left alone.
- **Slash opens enabled skills** — search and choose a skill, then add the task in the same input instead of picking a shortcut question.
- **Web exports are more reliable** — regular browsers start downloads directly from the click; unreadable images and models known not to support vision get a clear explanation.

### Downloads

- Windows 10/11: [`starburst-recorder-0.14.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.14.0/starburst-recorder-0.14.0-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.14.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.14.0/starburst-recorder-0.14.0.apk) (~62 MB, release-signed)

## 0.13.1 · 2026-11-03

Assistant cards are editable before you confirm, and one batch finishes in one round

### What's new

- **Edit a card before confirming it** — name, grams, calories, amount, weight, bedtime and wake time, and body text are all editable on the pending card; numbers must be above 0 and required fields cannot be blank. A mistyped figure no longer needs a write followed by a model-driven update round.
- **One batch, one round** — several foods from one meal, several transactions from one ledger entry, or several exercises from one session now all produce cards in the same round. The cap went from 3 to 8, so nothing is left over for you to remember.
- **Cards that fail now say why** — when a card cannot be built or is deferred past the cap, the reply states which one and why; the "N cards waiting for confirmation" line is counted by the interface itself instead of trusting the model's "your cards are ready".
- **A tighter floating assistant panel** — message actions are icons, plan mode and deep thinking share one row of chips, clear / export moved into "⋯", context usage collapsed to a thin line, and the panel can grow to 88% of the screen instead of 75%. Focus is trapped inside the panel, a link that changes the page closes it, and dragging on the backdrop no longer scrolls the page behind.
- **The week view shares the calendar palette** — diary orange, health green, finance blue; each day card is tinted by how many records it holds, and count chips now carry a colour dot that matches the legend.
- **"That day's records" opens the day page** — the entries in the finance day view and the list both go to the one-day page, where diary, notes, intake, sleep, training, money and schedule line up in one timeline.
- **Install the web app on your home screen** — PWA installation, offline opening and background reminders are supported. Reminders sync only their time and category, never diary or schedule content.
- **Backups can carry preferences** — export warns when a file may contain API keys, and you can encrypt just the key fields with a passphrase. Older backups are not encrypted retroactively.

### Downloads

- Windows 10/11: [`starburst-recorder-0.13.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.13.1/starburst-recorder-0.13.1-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.13.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.13.1/starburst-recorder-0.13.1.apk) (~62 MB, release-signed)

## 0.13.0 · 2026-11-03

Assistant answers can be edited, branched and taken away — and you control the generation

### What's new

- **Every answer is actionable now** — copy it, regenerate it, or delete from that message onward. Regenerating keeps the old answer as a previous version; flip back with "Version 1/2" and compare.
- **Edit one line, branch from there** — editing a sent message saves it into a new branch while the original chat stays untouched; branches in the same group switch straight from the chat list.
- **Multi-select and export** — select or select-all messages, then copy, export or delete in bulk. Export as Markdown, TXT, JSON or a long image, with optional tool traces and action cards; Android opens the system picker.
- **Answers render Markdown** — headings, lists, code blocks, quotes, tables and links all display properly. No innerHTML, and links are limited to http(s) and mailto.
- **Stop, steer, queue** — stop generation at any time without leaving a half-written answer; a requirement added mid-reply is carried into the next step; messages sent while it is working queue up and go one by one.
- **Plan mode** — the assistant first gives a 2–5 step plan, without acting or showing confirmation cards; turn plan mode off after confirming and it executes. The switch travels with your preferences in backups.
- **@ references** — reference today / yesterday / the last 7 days, or a diary entry, note, transaction, food item or meal template, so the request is precise.
- **/ shortcuts** — type / to bring up common questions and fill them straight into the input.
- **Undo this turn's writes** — completed actions from one reply can be rolled back in one tap, and anything that failed is called out.
- **The date bar no longer truncates dates** — relative day and weekday step aside based on the actual width of that row; thresholds scale with text size so the date always stays whole.
- **Touch targets and alignment** — assistant card cancel/undo, options and message actions are now 44px tall; the schedule header buttons align right.

### Downloads

- Windows 10/11: [`starburst-recorder-0.13.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.13.0/starburst-recorder-0.13.0-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.13.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.13.0/starburst-recorder-0.13.0.apk) (~62 MB, release-signed)

## 0.12.1 · 2026-11-02

The backup now carries your settings too, and Back follows the trail you came in on

### What's new

- **The assistant now sees what happened to its cards** — confirm, reject, undo or a failed write is fed back on the next turn. Rejected cards are not proposed again, and failures explain the reason before you decide whether to retry.
- **Backups cover your preferences** — appearance, language, care mode, assistant memory and skills, AI models, image quality, weather location and update channel now travel with the backup. If the file contains an API key, the export warns you not to share it.
- **AI chats are part of the backup** — a new "AI chats" section can be exported on its own; merging matches by chat id, replacing restores the whole set, and empty chats are left out.
- **All records gained filters** — All / Diary / Notes, each with its own count. Filter and page live in the URL, so opening an entry and coming back lands you exactly where you were; the trash sits in the header, and a single page no longer shows a pager.
- **Back is a real stack now** — it returns to the previous page, so entries opened from search, the calendar or a list go back to where they came from, and the page's own parent is only the fallback. Leaving an edited entry with unsaved changes no longer pushes an extra history entry either.
- **The training card no longer sends both buttons to the same place** — "Log one" opens the form in place, and "View records" goes to the training page.
- **All four reports live in Review** — daily, weekly, monthly and yearly reports moved into the Review tab; the week view no longer carries its own weekly-report button.
- **Reports follow a more detailed multi-dimensional format** — conclusion, comparison with the previous period, the three calorie lines, protein sources, macro split, meal timing and eating window, calorie sources, training recovery, weight and body signals, within-week or month-by-month patterns, risks and next steps. If the data has no exercise burn or sodium / processing labels, the report does not guess.
- **Small UI fixes** — spillover days in the month grid show their date instead of being blank clickable cells; delete-card titles now use the same list as the permission layer.

### Downloads

- Windows 10/11: [`starburst-recorder-0.12.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.12.1/starburst-recorder-0.12.1-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.12.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.12.1/starburst-recorder-0.12.1.apk) (~62 MB, release-signed)

## 0.12.0 · 2026-11-02

The assistant goes from reading records to changing them

### What's new

- **The AI assistant can now act** — it searches all fourteen record types, reads charts and old photos, and adds, edits or deletes schedules, diary entries, notes, spending, food, sleep, training, weigh-ins and the health profile. Every write shows a preview card first; deletes always ask for confirmation, and completed writes can be undone.
- **Auto-save is for creates only** — the "save new entries automatically" permission is now an allow-list, so edits and deletes can no longer be written straight from a sentence.
- **Nutrition estimates can use reference photos** — food and meal AI chats take up to three images (nutrition label or the dish itself), and only the latest user message carries them.
- **Meals have their own cover** — upload or take a cover photo; without one it falls back to the first component photo. Share codes and backups carry it.
- **All diary entries and notes in one list** — 20 per page, newest first; a diary row opens its editor, a note row jumps to that day.
- **Calendar and week views swipe** — swipe the month grid to change months and the week view to change weeks, using the same date logic as the paging buttons.
- **TDEE no longer counts today** — today's unfinished weigh-ins and intake are excluded, and the health page and trend page share the same calculation.
- **Use your own floating-ball image** — pick and compress an image, preview it live and restore the default; when peeking it keeps at least 44px on screen.
- **Search and the ledger** — global search covers ten record types with exact tag matching; the finance page supports batch selection, swiping between periods, undoable deletes and red / green income and expense colours.
- **Stability and safety** — desktop AI requests and update downloads gained timeouts and path guards; purging from the trash refreshes the list immediately; schedule and training backups are split into finer sections.

### Downloads

- Windows 10/11: [`starburst-recorder-0.12.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.12.0/starburst-recorder-0.12.0-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.12.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.12.0/starburst-recorder-0.12.0.apk) (~62 MB, release-signed)

## 0.11.1 · 2026-11-02

The ledger in day, month and year views; the weight curve becomes readable

### What's new

- **Three Finance views**: switch between day, month and year; paging moves one day, one month or one year at a time, and the view keeps the date you were on.
- **A whole year at a glance**: the yearly view lays out income, spending and balance for all twelve months — click a month to return to its entries.
- **The weight trend is now clickable and readable**: tap a dot to see its date and weight, and the day panel below follows; on the home card each dot opens that exact day.
- **Charts carry their numbers**: high / middle / low gridlines, a value on every point when the range is short, high and low labels when it is dense, and first / middle / last dates along the axis.
- **No more shrinking text on small phones**: chart numbers use a fixed-size HTML layer, so they stay legible on narrow screens.

### Downloads

- Windows 10/11: [`starburst-recorder-0.11.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.11.1/starburst-recorder-0.11.1-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.11.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.11.1/starburst-recorder-0.11.1.apk) (~62 MB, release-signed)

## 0.11.0 · 2026-11-02

Calendar, schedules and reviews arrive — one day, one timeline

### What's new

- **Calendar overview**: the month grid blends diary, health and finance counts into one shade, with a legend that can filter to a single area; days with schedules carry a small dot
- **Day page**: open any day from the calendar to see diary, notes, food, sleep, training, finance and schedules as one timeline, each linking back to its own page; the date bar supports swiping between days
- **Schedules and recurring tasks**: one-off, daily or weekly repeats with a time and reminder; desktop shows a system notification, Android pre-schedules local notifications, and one-off items only reserve the next 30 days
- **Trash**: deleted schedules go to a trash page where they can be restored, purged individually or emptied at once
- **Week view**: all seven days in one column with plans, completion state, record counts and spending per day, plus a quick add for any day
- **Monthly review**: days with records, entries written, income and spending, average sleep, training, food and weigh-ins, with a per-day grid and recurring-task completion rate and streaks
- **AI weekly and monthly reports**: hand this week or month to your own model for an editable review, copy it, or save it as today's diary; an unconfigured model shows a link to settings
- Search and tags: diary, notes and finance entries carry tags, and search results group by type

### Downloads

- Windows 10/11: [`starburst-recorder-0.11.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.11.0/starburst-recorder-0.11.0-setup.exe) (~96 MB)
- Android 10+: [`starburst-recorder-0.11.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.11.0/starburst-recorder-0.11.0.apk) (~62 MB, release-signed)

## 0.10.4 · 2026-11-01

Share QR codes work again; the batch bar and sleep strip fall into place

### What's new

- **The share QR code now appears**: the share payload compressed with a write-before-read pattern that deadlocked, leaving the dialog on an empty QR area; the reader is now attached first, so the QR code renders, and incoming-share decoding is fixed the same way
- **Food and meal rows gained a permanent share button**: no need to dig into the "⋯" menu for the QR entry
- **The batch action bar no longer disappears**: it is attached to the page root, so neither the content area's stacking context nor the Android bottom navigation can hide it, across all batch pages
- **The sleep bar now spans 24 hours on each side**: naps and cross-day sleep draw in full, with midnight still centred
- **Secondary buttons gained icons**: emoji on the version page became the shared icon set, and batch bar, row menu and primary actions across health / training / settings / finance now carry matching icons

### Downloads

- Windows 10/11: [`starburst-recorder-0.10.4-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.4/starburst-recorder-0.10.4-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.10.4.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.4/starburst-recorder-0.10.4.apk) (~61 MB, release-signed)

## 0.10.3 · 2026-11-01

Updates stop downloading the same installer twice

### What's new

- **Update installers are no longer downloaded twice**: after a download, if you close the installer by accident, tapping update again now looks for a complete installer on disk and opens it directly — on desktop and Android alike
- Downloads are written to a temporary file and renamed only when finished, so an interrupted download cannot pass as a complete installer

### Downloads

- Windows 10/11: [`starburst-recorder-0.10.3-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.3/starburst-recorder-0.10.3-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.10.3.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.3/starburst-recorder-0.10.3.apk) (~61 MB, release-signed)

## 0.10.2 · 2026-11-01

High contrast now applies in every theme

### What's new

- **Elder-care high contrast is fixed**: it used to work only in the default dark theme, and did nothing after switching to light, paper, mist or any other explicit palette; secondary text and dividers now get stronger in every theme

### Downloads

- Windows 10/11: [`starburst-recorder-0.10.2-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.2/starburst-recorder-0.10.2-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.10.2.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.2/starburst-recorder-0.10.2.apk) (~61 MB, release-signed)

## 0.10.1 · 2026-11-01

Foods and meal sets can be shared by QR code

### What's new

- **Share foods and meals**: the row menu in the food library gains Share, showing a QR code the other person can scan; photos do not fit in a QR code, so the full configuration can be copied as a share code or saved as a `.starburst-share` file, and the receiver imports it with photos intact
- **A "receive a share" entry**: the top-right corner of the food library scans or pastes a share code and previews what is inside before importing; foods with the same name are reused and duplicate meal names get a suffix
- **The share format is extensible**: documents carry a `kind` field, so later share types such as diary presets or training plans only need one adapter
- **Action buttons carry icons**: New, Import, Export, Delete, Edit, Scan and Share each have a matching icon

### Downloads

- Windows 10/11: [`starburst-recorder-0.10.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.1/starburst-recorder-0.10.1-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.10.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.1/starburst-recorder-0.10.1.apk) (~61 MB, release-signed)

## 0.10.0 · 2026-11-01

Training lands, and finance becomes a complete module

### What's new

- **Training**: log strength, cardio, mobility and ball sports, with an exercise library grouped by muscle; copy your last session, set a weekly plan with reminders, and see today's volume and this week's progress on the health home; the training page has a trash bin plus single-entry export and record-level import
- **The assistant can manage training**: four new tools to read stats, log a session, edit and delete — one sentence is enough
- **Finance is complete**: attach a receipt photo, keep time to the second, turn one sentence into an entry with AI, and add a meal expense while logging food; export a single entry as JSON, import at record level, or pick entries for this month; a new trash page; finance conflicts are listed one by one when merging a backup instead of silently overwriting
- **Food-photo estimates are fixed**: calories, protein, carbs and fat all get values instead of calories only; AI estimates directly without repeated questions and decides whether to save a food or a meal
- **Training reminders on the health home**: both the plan reminder and the inactivity nudge are checked there, without opening the training page first

### Download

- Windows 10/11: [`starburst-recorder-0.10.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.0/starburst-recorder-0.10.0-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.10.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.10.0/starburst-recorder-0.10.0.apk) (~21 MB, release-signed)

## 0.9.1 · 2026-11-01

The assistant panel is rebuilt; suggestions match your day

### What's new

- **A new layout for the assistant panel**: starting a chat is a round accent button, the chat list is plain text with a count badge, suggested questions fold into one full-width strip, deep thinking is a switch with a knob, and attachments are icon buttons — no more a screen full of identical pale pills
- **Suggestions are built from your actual situation**: expanding “Let AI suggest what to say next” sends today's intake and protein, last night's sleep and quality, the past seven days of entries, notes and money, plus your profile and latest weigh-in; the prompt forbids inventing numbers that are not there
- **Chats are easier to manage**: rename any chat (leave it empty to go back to the automatic title), see the message count and last-used time per row, and delete in two steps so a stray tap cannot lose a conversation; the dialog header keeps a single close button
- **Retry is now underlined text** instead of a button lookalike, and the memory and skills links collapsed into a quiet “text · text” row

## 0.9.0 · 2026-11-01

Multi-chat and attachments, with context usage on show

### What's new

- **Multiple conversations**: start, switch and delete chats, each with its own context; the old single thread migrates into the first one
- **Image and text attachments**: up to 3 per message; images are scaled to 1280 px and text files keep their first 6000 characters
- **Suggested follow-ups**: three tappable questions picked from the last answer, with no extra tokens spent
- **Working indicator**: “Processing · N sec” and “Looking up {tool}”, plus how many lookups ran and how long they took
- **Context and tokens**: real usage from the provider, a context percentage, this turn's tokens and how many messages were compacted
- **Tighter lookups**: six rounds per turn, ten real lookups at most, cached repeats, and prompts that ask for one complete query
- **Two charts in Finance**: this month's spending by category and a half-year trend
- **Health import on Android (experimental)**: read-only weight and sleep from Health Connect, skipping days already logged
- **Copy fixes**: the floating ball description now says it is always shown, and stale “assistant not connected” text is gone

### Download

- Windows 10/11: [`starburst-recorder-0.9.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.9.0/starburst-recorder-0.9.0-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.9.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.9.0/starburst-recorder-0.9.0.apk) (~16 MB, release-signed)

## 0.8.1 · 2026-11-01

The assistant can edit and delete, under three permission levels

### What's new

- **Daytime naps**: log several naps per day with their own start and end times; naps stay out of the nightly total and show up separately on the sleep page
- **The assistant can edit and delete**: change diary entries, notes and finance records, and delete finance, notes, intakes and sleep entries. Deletions always ask first, go to the recycle bin and can be undone
- **Three edit permissions**: read only, ask before changing, or change directly; additions and edits save at once under "change directly", while deletions still need confirmation
- **A Claude Code-style conversation**: every lookup, its result summary and the elapsed time can be expanded, keeping process and answer apart
- **Skills and multiple choice**: the assistant can ask you a multiple-choice question; skills published on the site can be installed from settings, and the site has a skill download page
- **Deep thinking switch**: available in settings and above the chat input; providers that support reasoning flags get them

### Download

- Windows 10/11: [`starburst-recorder-0.8.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.8.1/starburst-recorder-0.8.1-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.8.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.8.1/starburst-recorder-0.8.1.apk) (~16 MB, release-signed)

## 0.8.0 · 2026-11-01

The assistant starts doing the work; finance starts keeping books

### What's new

- **The assistant can act**: log spending, write a note or diary entry, record sleep, weigh in or log food; every write is previewed, applied only after confirmation, and can be undone
- **Long-term memory and saved conversations**: maintain preferences, goals, habits and facts under Assistant → Memory; the floating ball and the full page share one thread
- **Finance is ready**: log income and spending, pick categories, edit or delete, see daily totals and a monthly balance; the month bar shows this/last month and a date range
- **One date bar everywhere**: diary, health and finance share the same rounded date control
- **Stable and beta channels**: switch under Settings → Version; betas ship on GitHub only

### Download

- Windows 10/11: [`starburst-recorder-0.8.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.8.0/starburst-recorder-0.8.0-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.8.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.8.0/starburst-recorder-0.8.0.apk) (~16 MB, release-signed)

## 0.7.0 · 2026-10-31

Weight trends get their own page; health metrics gain range views

### What's new

- **The weight trend gets its own page**: open it from the chart on the health home, switch between 7 / 30 / 90 days, and tap a point or a record to inspect a day
- **More health metrics**: average intake, average sleep, protein-goal days and estimated TDEE for the range; the selected day adds energy gap, protein progress, the difference from ideal sleep and BMI
- **Two ways to edit an intake**: choose "Edit this entry only" or "Edit and update food library"; the latter converts the edited values back to per 100 g
- **Meal thumbnails**: the meal form shows a cover and component thumbnails; the selected list in "Log an intake" now sits on its own layer, clearly apart from the entries above
- **Unified buttons**: "Add a food" and "From one sentence" now match Confirm as solid primary buttons

### Download

- Windows 10/11: [`starburst-recorder-0.7.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.7.0/starburst-recorder-0.7.0-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.7.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.7.0/starburst-recorder-0.7.0.apk) (~16 MB, release-signed)

## 0.6.3 · 2026-10-31

Meal sets open for detail, and can be copied

### What's new

- **Meals open a detail view**: components, grams, total calories and protein, plus any deleted components are listed
- **Meals can be duplicated**: copy one from the menu with the same components and grams, and the name gets a copy suffix
- **Meals now match single foods**: detail, edit, copy and delete all live in the same row menu

### Download

- Windows 10/11: [`starburst-recorder-0.6.3-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.3/starburst-recorder-0.6.3-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.6.3.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.3/starburst-recorder-0.6.3.apk) (~16 MB, release-signed)

## 0.6.2 · 2026-10-31

Intake entries become editable again

### What's new

- **Intake entries can be edited again**: tap ✎ in the list or edit from the detail view; regular foods let you change name, time, portion and nutrition, while meals recalculate proportionally from component grams
- **Day switching now has motion**: the five date pages slide in by direction; elder-care reduced motion or the system setting turns it off
- **Easier back navigation**: the back buttons on the intake, sleep and weight pages moved to the left; the finance data foundation is in place, with the monthly ledger UI coming next

### Download

- Windows 10/11: [`starburst-recorder-0.6.2-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.2/starburst-recorder-0.6.2-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.6.2.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.2/starburst-recorder-0.6.2.apk) (~16 MB, release-signed)

## 0.6.1 · 2026-10-31

Swipe the whole page to change days; night waking gets a time

### What's new

- **Swipe anywhere to change the day**: diary, health home, intake, weight and sleep pages all switch with a left or right swipe; inputs and horizontally scrollable areas are left alone
- **Night wakes carry exact times**: log each wake with a time and minutes awake, and the count and total awake time add up automatically; older records keep showing their count and minutes until you add times
- **The new field travels with backups**: wake times are exported, imported and compared for conflicts, and older backups still load

### Download

- Windows 10/11: [`starburst-recorder-0.6.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.1/starburst-recorder-0.6.1-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.6.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.1/starburst-recorder-0.6.1.apk) (~16 MB, release-signed)

## 0.6.0 · 2026-10-31

Hand-drawn illustrations, and a food library you can export selectively

### What's new

- **Draw your own illustrations in diaries and notes**: the image source adds "Draw it yourself", with pen, eraser, colour, brush size, undo and clear; the drawing is inserted as an image
- **Food library entries can be picked for export and import**: record export gains a food category that mixes with diary, notes and health records in one file; import reads the same file with photos carried in JSON (readable formats note that photos are JSON-only)
- **Lighter food-photo processing**: the decoded original bitmap is released and the canvas recycled right after compression, so saving on low-memory phones is less likely to be killed

### Download

- Windows 10/11: [`starburst-recorder-0.6.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.0/starburst-recorder-0.6.0-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.6.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.6.0/starburst-recorder-0.6.0.apk) (~16 MB, release-signed)

## 0.5.2 · 2026-10-31

The date bar stays pinned; sleep logs its night wakings

### What's new

- **Sticky header**: the date bar and entry points stay pinned on diary, health, and the intake / weight / sleep sub-pages as lists scroll
- **Sleep tracks night waking**: record how many times you woke and the total minutes awake, shown right on the sleep card and detail
- **Health is easier to use**: food thumbnails in the intake list, a permanent food-library entry on the intake page, a fixed mobile layout for the weight card, and a bold red back button on sub-pages
- **Safer import/export**: merge import now compares weigh-ins, ideal sleep schedule and weigh-in setting, so these profile differences are no longer silently overwritten

### Download

- Windows 10/11: [`starburst-recorder-0.5.2-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.5.2/starburst-recorder-0.5.2-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.5.2.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.5.2/starburst-recorder-0.5.2.apk) (~16 MB, release-signed)

## 0.5.1 · 2026-10-30

Desktop imports with images no longer fail

### What's new

- **Fixed importing backups on Windows desktop**: entries and notes with photos no longer fail on replace-import, and importing only notes no longer writes their photos wrong
- **Merge import now flags photo differences**: same text but different photos counts as a conflict, with both photo counts shown — a backup can no longer silently overwrite your local photos

### Download

- Windows 10/11: [`starburst-recorder-0.5.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.5.1/starburst-recorder-0.5.1-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.5.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.5.1/starburst-recorder-0.5.1.apk) (~16 MB, release-signed)

## 0.5.0 · 2026-10-30

Photos while picking food, and clear notes on every estimate

### What's new

- **Food photos while logging intake**: photos from the food library now show up in the picker of "Log intake"; tap a thumbnail to view it full screen and swipe through the batch, with thumbnails also in the portion and meal-component steps
- **A clearer word on health numbers**: TDEE, estimated TDEE and every food's calories are estimates — the health page explains this once on first visit, and a small note stays beside the intake card, weigh-in card, body profile and AI answers; tap it for the full explanation. Your real metabolism is a matter for a check-up and your doctor
- **The three health sub-pages now match the diary / notes toolbar**: intake, sleep and weight actions are equal-width filled buttons in two columns; when the count is odd the trash link spans the full row, so narrow phones no longer show ragged rows with an empty slot

### Download

- Windows 10/11: [`starburst-recorder-0.5.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.5.0/starburst-recorder-0.5.0-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.5.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.5.0/starburst-recorder-0.5.0.apk) (~16 MB, release-signed)

## 0.4.0 · 2026-10-30

Notes and diary pages take images

### What's new

- **Photos in notes and diaries**: stamps can be photo-only (camera or gallery), up to 9 per entry; diary body embeds images with markers and renders mixed text and images; images are compressed and stored inline, and travel with backups
- **Slimmer health home**: the three cards are now metric cards; the ideal sleep schedule moved into the sleep card (a minimal profile is created automatically if you don't have one)
- **Record-level import for sleep / weights**: import single-record JSON files (same-day entries are overwritten), plus cross-day batch delete and export; the Data & Backup import recognizes these files too
- **Cleaner exports**: Markdown / plain-text export and AI polish automatically strip image markers
- **Dialogs no longer cut off on phones**: every dialog, the image viewer and the assistant sheet now render at the top layer, so the bottom navigation can't cover them and panels are never half-visible

### Download

- Windows 10/11: [`starburst-recorder-0.4.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.4.0/starburst-recorder-0.4.0-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.4.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.4.0/starburst-recorder-0.4.0.apk) (~16 MB, release-signed)

## 0.3.1 · 2026-10-29

Ask the AI whether a portion fits, before logging it

### What's new

- **Ask AI before you log it** — while adding a food, pick the dish and grams and ask right away whether this portion works; AI sees this portion's macros, what you have eaten today and what is left. Once an item is in the intake list, it is no longer offered for questions
- **Window resets after the keyboard closes** — on Android the interface no longer stays pushed up after typing and dismissing the keyboard; the fix lives in the app shell and covers every input

### Downloads

- Windows 10/11: [`starburst-recorder-0.3.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.3.1/starburst-recorder-0.3.1-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.3.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.3.1/starburst-recorder-0.3.1.apk) (~16 MB, release-signed)

## 0.3.0 · 2026-10-29

The assistant starts reading your records

### What's new

- **The AI assistant can look things up** — besides chatting, it browses your diary, notes, finance and health records by date or keyword and tells you what it checked; the page and the floating bubble share one conversation UI
- **Health records get their own pages** — intake (`/health/intakes`), sleep (`/health/sleeps`) and weight (`/health/weights`) each have a detail page with the same day navigation as the journal; the three home cards keep a summary, a quick-add action and a View records link
- **Weight trend line** — the weigh-in card draws a line, switchable between 3 / 5 / 7 / 30 days; too few points shows a hint instead of a misleading line
- **Sleep bar** — midnight sits in the centre, the solid block is the night you actually slept and the pale block is your ideal schedule; ideal bedtime and wake time are set on the sleep page
- **Preset-library notes** — the intake, weight and sleep cards add a one-line comment from your preset library
- **Photos in the food library** — attach a square thumbnail (512 px long edge) to common foods, visible in the list and detail views and carried with backups
- **Weight in record export** — weight is now the fifth record kind you can tick; the weight and sleep pages also export a single record as JSON
- **Desktop updates install themselves** — after the download finishes the installer launches and the old app quits 1.2 seconds later, no manual double-click needed
- **Care mode text size fixed** — text size only applies while the master switch is on; turning it off restores the standard size and keeps your chosen level
- **Desktop SQLite profile completed** — ideal schedule, weigh-in history, reminder settings and food photos are now real columns, with automatic migration for existing databases

### Downloads

- Windows 10/11: [`starburst-recorder-0.3.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.3.0/starburst-recorder-0.3.0-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.3.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.3.0/starburst-recorder-0.3.0.apk) (~16 MB, release-signed)

## 0.2.13 · 2026-10-29

Elder-care mode, a sleep diary and weighing reminders arrive

### What's new

- **Care mode for elders** — a dedicated page under Me → Care with four text sizes (standard / large / extra large / huge = 100 / 115 / 130 / 150%) scaling the whole interface; larger tap targets, higher contrast and reduced motion; destructive actions need a second tap
- **Sleep log** — record bedtime, wake time, quality and notes on the Health page, with computed duration; soft delete with undo and a separate trash page; sleep is included in backups, imports, single-record export and AI drafting material
- **Weekly fasting weigh-in and derived TDEE** — the profile TDEE is now labelled Reference TDEE; set a weekly weigh-in day and reminder time in the weigh-in card, with an in-app banner plus a system notification (local notifications on Android); after logging weight, the intake bar gains a Derived TDEE line based on the last 14 days of real intake and weight change, hidden until there is enough data
- **Ask AI** — sitting right below Add intake: five preset questions plus free follow-ups, with today's intake, profile, all three calorie lines and the conversation history as context
- **Choose your download source** — pick Gitee or GitHub on the Version page; the chosen one is tried first and falls back to the other
- **Sleep in single-record export** — tick Sleep together with diary, notes, intake and finance in one file

### Downloads

- Windows 10/11: [`starburst-recorder-0.2.13-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.13/starburst-recorder-0.2.13-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.2.13.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.13/starburst-recorder-0.2.13.apk) (~16 MB, release-signed)

## 0.2.12 · 2026-10-28

Android batch mode and overflowing dialogs fixed

### What's new

- **Intake list buttons unified** — Batch and Trash are now small solid buttons matching the rest of the app
- **Android batch fixed** — Back now exits batch mode instead of leaving the page; changing the date exits batch mode so you can't delete records you can't see; tapping the selection circle works
- **Dialogs stay on screen** — panel height accounts for the notch and gesture bar, and long content scrolls inside; the viewport shrinks with the keyboard so inputs aren't pushed away
- **Desktop windows fit the screen** — size presets and restored positions are clamped to the current work area

### Downloads

- Windows 10/11: [`starburst-recorder-0.2.12-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.12/starburst-recorder-0.2.12-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.2.12.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.12/starburst-recorder-0.2.12.apk) (~16 MB, release-signed)

## 0.2.11 · 2026-10-28

The interface speaks nine languages

### What's new

- **Nine interface languages** — Simplified and Traditional Chinese, English, Japanese, Korean, German, French, Russian and Spanish, switchable under Me → Settings → Language; the change applies immediately and is remembered
- **Every string goes through the language keys** — AI errors, weather lookups, export titles and file names, backup file names and the window title all follow the current language
- **Fixed the meal review dialog** — after storing a new food and logging it, the item disappears from the pending list instead of staying marked as unhandled
- **Dialogs stay on screen** — long content scrolls inside the panel, and an error message that makes the panel grow no longer pushes it off the top
- **Export a single record** — diary slips, the stamp timeline and health intakes each have their own JSON export for one record; the batch export window now pages by category, one kind at a time
- **Health targets follow the profile** — today uses your current body profile, while past days keep the profile from the first intake of that day, so later weight edits cannot rewrite history

### Downloads

- Windows 10/11: [`starburst-recorder-0.2.11-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.11/starburst-recorder-0.2.11-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.2.11.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.11/starburst-recorder-0.2.11.apk) (~16 MB, release-signed)

## 0.2.10 · 2026-10-26

Export only the records you pick

### What's new

- **Export only the records you pick** — mix diary entries, quick notes, health intake and finance records in one file for AI or someone else, without exporting the whole library
- **Three formats** — Markdown grouped by date and type, clean plain text, or JSON with every field kept
- **Two entry points** — Data & backup in Settings, and the batch bar in the intake list

### Downloads

- Windows 10/11: [`starburst-recorder-0.2.10-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.10/starburst-recorder-0.2.10-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.2.10.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.10/starburst-recorder-0.2.10.apk) (~16 MB, release-signed)

## 0.2.9 · 2026-10-26

Three mobile layout drifts put back in place

### What's new

- **Home sits in the middle again** — the mark and title no longer hug the top edge on phones, and the whole block is centred in the viewport
- **Long dialogs stay on screen** — content scrolls inside the panel, so buttons and fields are always reachable
- **Top-bar menus stay on screen** — on narrow phones the Insert / File / Tools menus open against the nearest edge instead of off the left side

### Downloads

- Windows 10/11: [`starburst-recorder-0.2.9-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.9/starburst-recorder-0.2.9-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.2.9.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.9/starburst-recorder-0.2.9.apk) (~16 MB, release-signed)

## 0.2.8 · 2026-10-26

Keep talking after an AI draft; clear the cache in settings

### What's new

- **Stamps get short IDs** — every stamp carries a 7-character code like diary entries do, and existing records are filled in automatically
- **Keep refining after AI compose** — ask for changes in plain words and get a whole new draft each round; hand edits are carried along
- **AI polish is a conversation too** — keep asking for tweaks until it reads right, then apply it to the diary
- **Steadier Android updates** — Gitee and GitHub are each tried once, so the download no longer hangs on GitHub in China
- **Clear cache in Settings** — one tap removes temporary files and downloaded installers; diary, stamps, health, finance and AI settings stay untouched

### Downloads

- Windows 10/11: [`starburst-recorder-0.2.8-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.8/starburst-recorder-0.2.8-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.2.8.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.8/starburst-recorder-0.2.8.apk) (~16 MB, release-signed)

## 0.2.7 · 2026-10-26

Download progress, and themes grow to nine

### What's new

- **Downloads show real progress** — tapping download opens a progress panel with bytes received and total size; it can't be dismissed by accident, and the system installer opens when it finishes
- **Three new themes** — Forest, Tide and Blossom join the existing six for 9 palettes in total, each with a slow-drifting ambient glow
- **A livelier interface** — pages, modals and toasts enter with short motions; nav icons lift on hover and glow on the current page; buttons press in
- **Theme changes no longer snap** — background, text and borders ease into the new palette together
- **The intake list collapses fully** — the health page shows just the heading, count and "Show all N" until you open it, leaving the first screen for what comes next

### Downloads

- Windows 10/11: [`starburst-recorder-0.2.7-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.7/starburst-recorder-0.2.7-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.2.7.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.7/starburst-recorder-0.2.7.apk) (~16 MB, release-signed)

## 0.2.6 · 2026-10-26

AI drafting picks its own material and looks back in time

### What's new

- **AI compose picks its own material** — toggle stamps, health intake and finances; if nothing is picked it says so instead of calling the model
- **It also reads back** — the last 14 days by default, or two days, today only or a custom range; a reversed range is blocked; older records only echo, never pass as today
- **Export has range and content controls** — selection, one day or a custom span, with diary and stamps toggled separately, weather and timestamps optional; JSON remains a full backup
- **The health page breathes** — the intake list starts collapsed to leave room for upcoming cards
- **Fixed in-app updates** — Android reports success only after the download finishes, failures are explicit, and the progress bar no longer vanishes early
- **Dates survive narrow screens** — the diary and health headers show the full date and wrap the actions below; timestamps carry the year
- **The site's "What's new" panel is readable again** — text no longer blends into the dark background

### Downloads

- Windows 10/11: [`starburst-recorder-0.2.6-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.6/starburst-recorder-0.2.6-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.2.6.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.6/starburst-recorder-0.2.6.apk) (~16 MB, release-signed)

## 0.2.5 · 2026-10-26

Data validation hardens; backups carry a version

### What's new

- **Hardened the data format** — row-level validation keeps broken records out, and impossible dates no longer slip into the database
- **Backups carry version numbers** — file version and data version are both recorded, so future upgrades won't strand old records
- **Fixed empty weather values** — days without weather survive an export/import round trip without sprouting blank strings

### Downloads

- Windows 10/11: [`starburst-recorder-0.2.5-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.5/starburst-recorder-0.2.5-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.2.5.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.5/starburst-recorder-0.2.5.apk) (~16 MB, release-signed)

## 0.2.4 · 2026-10-26

Every record shows when it was created and edited

### What's new

- **Every record shows timestamps** — "Created …", plus "Edited …" only when it really was, kept out of the way

### Downloads

- Windows 10/11: [`starburst-recorder-0.2.4-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.4/starburst-recorder-0.2.4-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.2.4.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.4/starburst-recorder-0.2.4.apk) (~16 MB, release-signed)

## 0.2.3 · 2026-10-26

Six themes, and big Android backups stop crashing the app

### What's new

- **Six theme modes** — Deep space / Dusk / Night / Clear day / Paper / Mist, each pairing with six accent colours
- **AI compose respects moments** — a quick note's time stays bound to its event; the AI no longer splits, merges or reorders
- **Download progress bar** — in-app upgrades show how much has arrived
- **Fixed the Android backup export crash** — backups are written in chunks, so large ones can't overwhelm the app
- Unified buttons, empty states and checkboxes; keyboard focus rings added

### Downloads

- Windows 10/11: [`starburst-recorder-0.2.3-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.3/starburst-recorder-0.2.3-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.2.3.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.3/starburst-recorder-0.2.3.apk) (~16 MB, release-signed)

## 0.2.2 · 2026-10-25

Presets move to the corner and work in notes too

### What's new

- **Preset library moved to the top-right** — open it any time from diary or quick notes; quick notes can insert presets now
- Fixed the preset library's doubled back arrow

### Downloads

- Windows 10/11: [`starburst-recorder-0.2.2-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.2/starburst-recorder-0.2.2-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.2.2.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.2/starburst-recorder-0.2.2.apk) (~16 MB, release-signed)

## 0.2.1 · 2026-10-25

A friendlier food library; one-line logging checks first

### What's new

- **Food library polished** — sorted by name, row actions tucked into a menu, tap a row for a read-only detail
- **Smarter one-line intake logging** — checked against your food library first, with unmatched items decided one by one
- Website gains a previous-versions entry

### Downloads

- Windows 10/11: [`starburst-recorder-0.2.1-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.1/starburst-recorder-0.2.1-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.2.1.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.1/starburst-recorder-0.2.1.apk) (~16 MB, release-signed)

## 0.2.0 · 2026-10-25

A version page and in-app updates arrive

### What's new

- **Version page** — check for updates and open the website from Me → Version
- **In-app updates** — a quiet check on startup, then download and launch the installer without leaving the app
- Chinese UI now reads Chinese release notes; Windows installer slimmed to ~95 MB

### Downloads

- Windows 10/11: [`starburst-recorder-0.2.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.0/starburst-recorder-0.2.0-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.2.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.2.0/starburst-recorder-0.2.0.apk) (~16 MB, release-signed)

## 0.1.0 · 2026-10-25

The first release: diary, notes, AI drafting and health logging

### What's new

- **First release** — one slip per day for diary, quick notes on a timeline, read-only paper view, trash and batch actions
- **AI compose** — three tones, nothing written until you confirm; works with any OpenAI-compatible endpoint, including a local model
- **Image import** — photograph a handwritten page and let a vision model read it into the editor
- **Weather** — one lookup per day via Open-Meteo, applied only when you accept it
- **Health** — body profile, TDEE, food library and meals, daily calorie and protein progress
- **Backup** — export Markdown, plain text or full JSON; import merges and walks you through conflicts
- Bilingual UI (Chinese/English), light and dark themes

### Downloads

- Windows 10/11: [`starburst-recorder-0.1.0-setup.exe`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.1.0/starburst-recorder-0.1.0-setup.exe) (~95 MB)
- Android 10+: [`starburst-recorder-0.1.0.apk`](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.1.0/starburst-recorder-0.1.0.apk) (~16 MB, release-signed)
