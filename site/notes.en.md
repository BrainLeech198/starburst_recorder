## 1.0.3 · 2026-12-13

Long AI assistant chats are no longer capped at 60 messages. Conversations now use IndexedDB, with a safe startup migration from the previous store; backups and cloud sync continue to include the full conversation.

### Improved

- **Continue long chats** — messages are no longer trimmed by count, and histories over 60 messages remain after reload. Requests still fit the model’s context window, and device storage remains the practical limit.
- **More reliable local storage** — old localStorage chats migrate to IndexedDB, and the old copy is removed only after the write succeeds. Backup import/export and cloud sync wait for chat writes; storage problems are shown in the assistant.

The upgrade migrates messages still present in the old store. Messages already trimmed by an earlier version cannot be recovered.

### Android updates

Version 1.0.3 keeps the package name and signing identity from 1.0.0. It can update 1.0.0, 1.0.1, or 1.0.2 in place while retaining app data. Versions 0.27.0 and earlier must follow the migration notice and verify a backup before upgrading.

### Downloads

- Windows 10/11: [starburst-recorder-1.0.3-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3-setup.exe) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3-setup.exe)
- Android 10+: [starburst-recorder-1.0.3.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3.apk) (same signing identity as 1.0.0) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.3/starburst-recorder-1.0.3.apk)

A local-first personal recorder with built-in AI. No sign-up is required, and records stay on this device by default. Cloud sync is not available yet; AI uses your own model and API key.

## 1.0.1 · 2026-12-13

AI record forms can now use photos to help fill in records, and the assistant can take a photo directly as an attachment.

### New

- **Photo assisted records** — finance, training, intake, weight, and measurement forms can prefill from a photo. Review and edit recognized values before saving.
- **Take a photo in the assistant** — the plus menu adds a camera option. Phones use the device camera; desktop can use an available webcam. Preview or remove a photo before sending.
- **Clearer image input** — photos are sent only to models that support images. They are used for the current request and are not automatically saved as a record or sent.

### Android updates

Version 1.0.1 keeps the package name and signing identity used by 1.0.0. It can be installed over 1.0.0 while retaining app data. Version 0.27.0 and earlier use a different signing identity and cannot be installed over 1.0.0 or later; follow the backup and migration notice before upgrading those versions.

### Downloads

- Windows 10/11: [starburst-recorder-1.0.1-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.1/starburst-recorder-1.0.1-setup.exe) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.1/starburst-recorder-1.0.1-setup.exe)
- Android 10+: [starburst-recorder-1.0.1.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v1.0.1/starburst-recorder-1.0.1.apk) (same signing identity as 1.0.0) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v1.0.1/starburst-recorder-1.0.1.apk)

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

Sleep tracking now includes nighttime wake periods in actual sleep duration and shows deep, light, REM, and awake stages on a timeline.

### Improved

- **Sleep stages and awakenings** — when deep, light, and REM totals are all available, total sleep equals their sum. If stage totals are incomplete, known awake time is subtracted from time in bed. Sleep cards show stage timelines and wake start/end times.
- **AI sleep recognition** — reads awake minutes and clearly visible stage intervals. Intervals estimated from a chart are marked for review before saving; aggregate history is not turned into an invented sequence.

### Downloads

- Windows 10/11: [starburst-recorder-0.26.1-setup.exe](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1-setup.exe) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1-setup.exe)
- Android 10+: [starburst-recorder-0.26.1.apk](https://gitee.com/Mr_brainleech/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1.apk) (release-signed) · [GitHub fallback](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.26.1/starburst-recorder-0.26.1.apk)

## 0.26.0 · 2026-12-08

Training now supports reusable templates, copies of recent workouts, and exercise progress. Android backup export shows file-writing progress. The Windows LAN server now displays connection QR codes and copyable addresses for Android clients.

### New

- **Training templates and progress** — save common workouts for reuse, review 30-day exercise trends, and compare a session with the previous one. Personal exercise tags also let older records stay linked to the same movement.
- **Reuse a recent workout** — start from the last session to avoid entering the same movements and sets again.
- **Quick LAN connection** — Windows shows a QR code for each server address and lets you copy it. Android scanning fills in the address; certificate fingerprint verification and one-time pairing are still required.

### Improved

- **Android backup progress** — after choosing a save location, see the amount written to the backup file. Completion, cancellation, and failure are reported. ZIP remains the default format, and older JSON backups can still be imported.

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

### Improvements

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

### Improvements

- **Choose multiple repeat dates** — select any weekdays, days 1–31 of the month, or several month/day dates each year. Dates a month does not have are skipped; February 29 occurs only in leap years. Rules run from the start date through the end date.
- **Apply reminders to more dates** — desktop notifications work while the app is open; Android schedules system notifications after permission is granted, including one-off schedules. For a closed web app, enable push on the Reminder settings page.
- **Keep rules in sync** — schedule backups and AI schedule creation or edits preserve the selected repeat dates.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.2-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.2/starburst-recorder-0.23.2-setup.exe)
- Android 10+: [starburst-recorder-0.23.2.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.2/starburst-recorder-0.23.2.apk) (release-signed)

## 0.23.1 · 2026-11-21

Bring health goals and health insights together under one entry, with goal management and a 30-day overview on one page.

### Improvements

- **One health analysis entry** — move it beside Body Measurements on the health home; manage goals and review the last 30 days on the same page.
- **Keep old goal bookmarks working** — the previous `/health/goals` address opens the combined health analysis page.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.1-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.1/starburst-recorder-0.23.1-setup.exe)
- Android 10+: [starburst-recorder-0.23.1.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.1/starburst-recorder-0.23.1.apk) (release-signed)

## 0.23.0 · 2026-11-21

Check-ins are editable, health trends use more consistent rules, and the built-in assistant can load an app guide when it needs one.

### Improvements

- **Edit check-in history** — change the note, photo, and recorded time for a daily check-in. Recurring tasks appear only on dates when they are active, keeping past schedules clear.
- **Align health trends** — exclude today, filter weight spikes supported by nearby readings, and use a 7-day rolling average. Hide derived TDEE when samples are insufficient or the estimate falls below the BMR safety floor; interval and weekly trends share one method.
- **Give the assistant app knowledge** — a built-in guide covers main screens, key rules, reminder differences across platforms, and code entry points. It loads when relevant and does not automatically read personal records.

### Downloads

- Windows 10/11: [starburst-recorder-0.23.0-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.0/starburst-recorder-0.23.0-setup.exe)
- Android 10+: [starburst-recorder-0.23.0.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.23.0/starburst-recorder-0.23.0.apk) (release-signed)

## 0.22.1 · 2026-11-20

The home switch is easier to find, narrow and wide layouts feel more balanced, and the floating assistant stays clear of bottom navigation.

### Improvements

- **Make the view switch clear** — move Home and Today’s checklist to the upper-left of the content area, with a clear selected state and keyboard support.
- **Give the first screen more room** — refine the top spacing and card gaps; keep the switch and menu apart on narrow screens.
- **Keep the assistant clear of navigation** — the floating assistant stays above mobile bottom navigation, including when it tucks to an edge.
- **Make empty-state actions useful** — image import and AI compose open setup guidance when AI is unconfigured; hide batch actions when there are no records, and remove the search hint about tags that are not shown.

### Downloads

- Windows 10/11: [starburst-recorder-0.22.1-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.22.1/starburst-recorder-0.22.1-setup.exe)
- Android 10+: [starburst-recorder-0.22.1.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.22.1/starburst-recorder-0.22.1.apk) (release-signed)

## 0.22.0 · 2026-11-20

Home now separates the four-card landing view from today's checklist, with clearer schedule, reminder-permission, and update flows.

### Improvements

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

### Improvements

- **Save a day-view diary directly** — save the draft to the selected date and return to that day. The dialog and success message make the destination clear; regular “Save as” still lets you choose a date.
- **Make workout validation specific** — pick mode asks for an exercise, duration, or note; quick cardio asks for duration or distance. Screen readers announce dynamic errors.

### Downloads

- Windows 10/11: [starburst-recorder-0.21.5-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.5/starburst-recorder-0.21.5-setup.exe)
- Android 10+: [starburst-recorder-0.21.5.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.5/starburst-recorder-0.21.5.apk) (release-signed)

## 0.21.4 · 2026-11-20

Open check-ins and their history from anywhere on a schedule card. Postcards now preserve each photo's full proportions, and recurring plans show their start and end dates.

### Improvements

- **Tap anywhere on a schedule card to check in** — the card body and checkbox both open the same record form, with daily history and exact times.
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

### Improvements

- **A shorter home checklist** — show the first three tasks by default, with controls to expand or collapse the rest.
- **Share actions in one place** — tap the top-right menu to scan a QR code or import a share code.

### Downloads

- Windows 10/11: [starburst-recorder-0.21.2-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.2/starburst-recorder-0.21.2-setup.exe)
- Android 10+: [starburst-recorder-0.21.2.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.21.2/starburst-recorder-0.21.2.apk) (release-signed)

## 0.21.1 · 2026-11-19

After adding a record from a day view, saving returns to the date you were viewing.

### Improvements

- **Return to the selected day after adding a record** — add a diary, finance entry, intake, sleep record, training session, or schedule from a day page; after a successful save, return to that date and see the new item in the timeline.
- **Cancel stays in place** — cancelling or closing an editor does not count as a save or navigate away.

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

Open training directly from home, find common workout actions sooner, and use a more compact training form on phones.

### What's new

- **Open training from home** — the training card is now on the home page and adapts to narrow screens.
- **Common training actions are at the top** — add, copy, templates, batch actions, trash, plans, and import are easier to find.
- **A simpler set form** — reps and load stay in the main area; rest time and RPE are grouped under expandable optional fields.

### Downloads

- Windows 10/11: [starburst-recorder-0.19.2-setup.exe](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.2/starburst-recorder-0.19.2-setup.exe)
- Android 10+: [starburst-recorder-0.19.2.apk](https://github.com/BrainLeech198/starburst_recorder/releases/download/v0.19.2/starburst-recorder-0.19.2.apk) (release-signed)

## 0.19.1 · 2026-11-13

Sleep charts now span 48 hours and reflect recorded sleep factors. Body measurements support multiple dimensions and trends. Training adds a dedicated progress area, weekly reviews, templates, user-set goals, and user-triggered AI feedback.

## 0.19.0 · 2026-11-13

Adds waist measurements and trends, AI health report previews, and improvements to training navigation and meal intake records.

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

Assistant runs continue across page and conversation switches, with changes to review; finance and health records are clearer too.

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

### What's new

- **Calendar AI reviews cover complete months and years** — fixes end-of-period comparisons and uses days with intake records for annual average calories.
- **AI models are a separate backup section** — choose model settings independently for export or restore; older backups migrate automatically, and passphrases are requested only for selected model sections containing keys.
- **Weekly and monthly finance trends use two line series** — compare income and expenses on the same timeline.
- **The website now opens the web app directly and adds mobile navigation** — the download entry remains on the home screen.

## Download

| Platform | File |
| --- | --- |
| Windows 10/11 | `starburst-recorder-0.17.4-setup.exe` (~96 MB) |
| Android 10+ | `starburst-recorder-0.17.4.apk` (~62 MB, release-signed) |

Android is sideloaded: allow "install unknown apps". If you previously installed a debug build, uninstall it first (different signature — the upgrade install will fail).
Storage follows the platform: SQLite on desktop, IndexedDB in browsers and WebViews.

## Known limitations

0.17.4 is still an early build, and the data format may change between versions — export a backup of anything you care about before upgrading. Older backups still import; AI chats travel with the backup and get noticeably larger when they carry image attachments. Health Connect import on Android is experimental and not yet verified on a real device; tell us if it cannot read anything.

**Important: backups exported before 0.13.1 may contain model names and API keys in plain text.** If an old backup was kept in cloud storage or email, or sent to someone, revoke every API key it may contain in your model provider's dashboard, generate fresh keys, and enter them under Settings → AI. Since 0.13.1 an export can encrypt the `apiKey` with a passphrase, but **that only protects files exported from now on** — old exports do not become safe on their own.

**About web reminders**: for a reminder to reach you while the app is closed, some server has to know *when* to remind you. What gets uploaded is the reminder slot (time and category), **never the content** — the server does not know you plan to weigh in at 8:00, and never sees schedule titles, training items, or diary entries.

**About subscribing**: email delivery is not enabled, so no subscription emails are sent. If enabled, Cloudflare will store the address and the email provider will process it for announcement mail; unsubscribing deletes the subscription record from the server.

MIT licensed. Mirror: https://github.com/BrainLeech198/starburst_recorder

## 0.17.2 · 2026-11-11

### What's new

- **Neat thumbnails for records without photos** — finance entries, intake history, and food or meal lists now show matching illustrated placeholders when no photo is set. Real photos still load on demand and remain previewable.

## Download

| Platform | File |
| --- | --- |
| Windows 10/11 | `starburst-recorder-0.17.2-setup.exe` (~96 MB) |
| Android 10+ | `starburst-recorder-0.17.2.apk` (~62 MB, release-signed) |

Android is sideloaded: allow "install unknown apps". If you previously installed a debug build, uninstall it first (different signature — the upgrade install will fail).
Storage follows the platform: SQLite on desktop, IndexedDB in browsers and WebViews.

## 0.17.1 · 2026-11-09

### What's new

- **Easier food browsing and intake picking** — the food library supports name search and tag filters; intake food and meal pickers sort by name or date added in either direction. Lists load in batches, with thumbnails fetched on demand.
- **Lighter diary, note and finance browsing** — date changes, archives, search and week/month reviews read summaries first; photos load only when shown or opened.
- **Fewer whole-library image reads** — AI reports, references, confirmed assistant actions, sleep batch lists and record imports read only the needed summaries or records. Explicit photo viewing and full backups still include the originals.

## Download

| Platform | File |
| --- | --- |
| Windows 10/11 | `starburst-recorder-0.17.1-setup.exe` (~96 MB) |
| Android 10+ | `starburst-recorder-0.17.1.apk` (~62 MB, release-signed) |

Android is sideloaded: allow "install unknown apps". If you previously installed a debug build, uninstall it first (different signature — the upgrade install will fail).
Storage follows the platform: SQLite on desktop, IndexedDB in browsers and WebViews.
