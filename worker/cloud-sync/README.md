# Cloud Sync Worker Pilot

This isolated Worker transfers full recovery snapshots and incremental change ZIP batches to private object storage. The selected remote adapter is Backblaze B2 through its S3-compatible API. The local upload smoke test continues to use Wrangler's local R2 emulator. Nothing in this pilot changes the existing Pages site or Web Push Worker.

## Safety boundary

- `CLOUD_SYNC_MODE` defaults to `disabled`. Every data endpoint returns `503` while disabled; local and remote modes must be explicitly selected.
- Browser origins are exact-matched against `APP_ALLOWED_ORIGINS`; there is no wildcard, `null`, or credentialed-cookie CORS. Preflight allows only `GET`, `POST`, `PUT`, and `DELETE` with the headers used by the client.
- The app supports email/phone OTP UI, protected token storage, device management, primary/replica sync, incremental push/pull, and pre-apply local ZIP protection. SMTP delivery and the remote email OTP path exist; that auth flow was verified with a local Wrangler Worker bound only to an isolated remote D1. The Worker code supports remote mode, but production remains `disabled`; SMS is not connected and no production authentication flow is enabled.
- The first user pilot is email OTP only through the already-tested 163 SMTP sender. Phone/SMS verification is deferred; do not configure SMS or enable `VITE_CLOUD_SYNC_PHONE_OTP_ENABLED` unless the user explicitly resumes that work. B2 setup gates the official pilot only. See the [cloud services overview](../../docs/CLOUD-SYNC.md) for project priorities.
- The remote config has no public route or Preview URL and keeps data APIs disabled. The deployed Cron runs at `0 4,16 * * *`, but exits immediately while the mode is disabled. No B2 bucket or credentials have been configured, and no user data has been uploaded.
- Production D1 `starburst-cloud-sync-pilot` has migrations `0001` through `0012` applied (verified with Wrangler; no pending migrations). Account, session, OTP, device, recovery-point, upload, and change-batch tables contain no user rows. The isolated auth-preview D1 has migrations `0001` through `0009` and no account or user-data rows after the smoke test. The production Worker has no public route or Preview URL; production APIs remain disabled. Do not publish a route until storage setup, credentials, and rollout plan are reviewed together.
- The primary automatically pushes while the app is active: on local change, network/focus resume, and a 30-second poll. The production `scheduled()` handler accepts `remote` mode and is deployed with the two daily UTC Cron times (`0 4,16 * * *`, Beijing noon and midnight). It remains inert while `CLOUD_SYNC_MODE=disabled`; scheduled recovery points and cleanup will not run until the storage setup is complete and remote mode is deliberately enabled.

## Local mock authentication and OTP test mode

- `POST /v1/auth/otp/request` accepts an E.164 phone number, creates a 6-digit challenge with a 5-minute TTL, 60-second resend delay, 5 requests per phone per rolling hour, and 20 requests per IP per hour. D1 triggers enforce the request limits in the same write transaction as challenge creation.
- `POST /v1/auth/otp/verify` accepts the phone, challenge ID, code, stable device UUID, device name, and platform. It allows 5 failed code attempts and consumes a valid challenge once.
- `GET /v1/auth/session` reports the current account/device/session expiry. `POST /v1/auth/logout` revokes an OTP session immediately.
- D1 stores only an HMAC phone lookup key, HMAC code digest, HMAC IP rate key, and SHA-256 session-token hash. It never stores the raw phone, code, or bearer token.
- Local HMAC keys derive from `LOCAL_DEV_TOKEN` unless explicit local values are configured. Production must use separate Wrangler Secrets named `PHONE_LOOKUP_HMAC_KEY`, `IP_RATE_LIMIT_HMAC_KEY`, and `OTP_CODE_HMAC_KEY`.
- `LOCAL_OTP_DEBUG=true` makes the local mock response include `debugCode`, solely for the fake-data HTTP smoke. It is in `.dev.vars.example`; do not add it to `wrangler.jsonc`, deploy it, or use this endpoint for real phone numbers.
- The settings UI consumes these local-only endpoints. The app persists the resulting session token with Android Keystore, Electron `safeStorage`, or in-memory browser storage; no token is written to `localStorage`.

## Upload flow

1. The caller creates the ZIP locally and supplies its byte length and ordered SHA-256 digest for each 8 MiB part.
2. `POST /v1/uploads` reserves capacity in D1 before asking the configured object-storage adapter to start a multipart upload.
3. `PUT /v1/uploads/{id}/parts/{number}` checks exact part size and SHA-256 before writing it. A previously confirmed identical part returns its existing ETag without another provider write.
4. `POST /v1/uploads/{id}/complete` requires every part, reconciles an already-completed object after a lost response, checks the B2 version ID, final size, and manifest metadata, then commits the capacity reservation in D1.
5. A new snapshot always uses a new object key. Failed or abandoned multipart uploads cannot replace a completed recovery point. The deployed Cron invokes `scheduled()` twice daily; it currently returns without touching D1 or object storage because production mode is disabled. A B2 bucket must also have a lifecycle rule that aborts incomplete multipart uploads after seven days. If cleanup or object validation is uncertain, the Worker keeps the reservation instead of claiming the bytes were removed.
6. `GET /v1/snapshots` and `GET /v1/snapshots/{id}` only expose completed snapshots belonging to the authenticated account. The manifest endpoint returns ordered part digests for client verification.
7. `GET /v1/snapshots/{id}/download` reads the exact B2 object version recorded in D1, then validates its version ID, size, ETag, and custom metadata before streaming the body. It never returns a public object URL or buffers the whole ZIP in Worker memory. R2's local adapter keeps its key-based behavior.
8. Incremental batches use `POST /v1/sync/batches/uploads`, then the same part, status, complete, manifest, and download routes by upload ID. `GET /v1/sync/batches?afterRevision=N` returns bounded metadata only. A non-contiguous revision chain returns `409 full_snapshot_required` so the client can compare a complete recovery snapshot before proceeding.
9. `GET /v1/recovery-points` lists server-confirmed instant and scheduled recovery points. `GET /v1/recovery-points/{id}` returns the full-ZIP baseline reference and revision bounds; `/batches?afterRevision=N` pages through its ordered delta chain. Recovery-point references pin required baseline/delta objects, including objects no longer in an ordinary active slot. Cleanup first claims an object with a short D1 lease and excludes pinned objects, so a concurrent scheduled point cannot reference an object already being deleted.

Change batches use an `archive_kind='changes'` row and their own D1 index. They never rotate a recovery slot or enter the recovery trash. Snapshot listing, trash listing, and expiry cleanup filter to `archive_kind='snapshot'`.

The manifest digest commits to total byte length, fixed part size, and the ordered list of part digests. The Worker verifies each part. ZIP CRC32 remains the archive reader's responsibility during restore; a multipart ETag is not treated as a whole-file SHA-256.

## Object storage adapter

- `src/objectStorage.js` implements Backblaze B2's S3-compatible multipart protocol using `aws4fetch` and Workers Web Crypto.
- Remote configuration selects `OBJECT_STORAGE_PROVIDER=b2`; the Worker remains disabled and has no B2 secrets or bucket configuration yet. Later, endpoint, bucket, region, key ID, and application key must be added through reviewed Wrangler variables/secrets. Never put credentials in source control or a `VITE_*` variable.
- The local config selects the existing R2 emulator so the end-to-end upload smoke can run offline.
- D1 stores upload metadata, the B2 object version ID, quota counters, and part hashes only. Each completed recovery point is one independent ZIP object; ZIP contents are not stored as rows or reconstructed from D1 chunks.
- Before enabling a B2 bucket, keep it private and configure a lifecycle rule for `AbortIncompleteMultipartUpload` after 7 days. B2 lifecycle processing is asynchronous, so the Worker also tries to abort explicitly and never releases a quota reservation after an uncertain abort.
- B2 download and permanent deletion always include the stored `versionId`. Cleanup verifies that exact version is gone before marking the D1 row purged and releasing quota. A missing version ID fails closed and keeps the quota occupied. Do not configure a short lifecycle rule that can remove versions during the 30-day trash/recovery-point retention window; the application performs exact-version deletion only after those references expire.
- If final object size or metadata does not match the upload manifest, keep its D1 state and reservation for inspection rather than attempting best-effort cleanup. Version IDs make a later reviewed deletion precise; key-only deletion is not used for B2.

## Conservative project limits

- 5 GiB total completed plus reserved bytes.
- 500,000 object writes and 5,000,000 object reads per UTC month, counted before provider calls.
- If D1 cannot update a counter, the request fails closed and does not call object storage.
- These are application limits, not provider billing guarantees. Backblaze currently advertises the first 10 GB of B2 storage free and provides per-category daily caps; verify the account's cap behavior and set conservative caps before enabling remote use. No claim of a zero-bill hard stop is made by this Worker.

## Local development and checks

From the repository root, copy `.dev.vars.example` to `.dev.vars` inside this directory and replace the placeholder with a long random local-only token. For an isolated smoke check, use the local-only Wrangler config and a dedicated ignored state directory rather than default Wrangler state:

```powershell
npm --prefix worker/cloud-sync test
npm exec -- wrangler d1 migrations apply starburst-cloud-sync-local --local --config worker/cloud-sync/wrangler.local.jsonc --persist-to .local/cloud-sync-smoke/state
npm exec -- wrangler dev --config worker/cloud-sync/wrangler.local.jsonc --persist-to .local/cloud-sync-smoke/state --ip 127.0.0.1 --port 8792
$env:CLOUD_SYNC_TEST_TOKEN = '<the same local-only token from .dev.vars>'
node worker/cloud-sync/test/local-upload-smoke.mjs
```

The adapter unit test uses synthetic credentials and mocked Fetch responses. The HTTP smoke uses a synthetic phone and ZIP in memory to test the local OTP lifecycle, one-time code use, logout, legacy test token compatibility, CORS, checksum rejection, retry idempotence, completion, account-scoped listing, manifest retrieval, exact byte-for-byte download, cancellation, and quota accounting. Neither test accesses a B2 account, remote Cloudflare resources, or app data. Stop Wrangler after the smoke check. Do not add `.dev.vars` or local runtime state to Git.

## Current endpoints

- `GET /health` — reports whether local mode is enabled; contains no account or user data.
- `POST /v1/auth/otp/request` — local-only mock code challenge; `debugCode` is returned only when local `LOCAL_OTP_DEBUG=true`.
- `POST /v1/auth/otp/verify` — consumes a valid challenge once and returns an opaque bearer token.
- `GET /v1/auth/session` — returns the current account/device and expiry without exposing the phone or token.
- `POST /v1/auth/logout` — revokes an OTP bearer session.
- `GET /v1/quota` — local pilot usage and application limits.
- `GET /v1/snapshots` — newest completed snapshots for the current account (up to 100).
- `GET /v1/snapshots/{id}` — manifest and ordered part hashes; incomplete and unknown IDs return `404`.
- `GET /v1/snapshots/{id}/download` — streams a completed ZIP after checking its D1 size, ETag, and metadata. The app must still verify each part and ZIP CRC before restore.
- `POST /v1/sync/batches/uploads` — start an incremental ZIP upload; uses the same `{ slot: "instant", sourceEpoch, baseRevision, byteLength, partSha256 }` request shape and keeps batches outside recovery slots.
- `GET /v1/sync/batches?afterRevision={n}` — bounded account-scoped batch indexes; returns `409 full_snapshot_required` on a gap or intervening full snapshot.
- `GET /v1/sync/batches/{id}` and `/download` — integrity manifest and streamed ZIP download for an incremental batch.
- `POST /v1/uploads` — JSON body: `{ "slot": "instant", "byteLength": 123, "partSha256": ["<64 lowercase hex chars>"] }`.
- `PUT /v1/uploads/{id}/parts/{number}` — raw bytes and `X-Chunk-SHA256` header.
- `GET /v1/uploads/{id}` — upload status.
- `POST /v1/uploads/{id}/complete` — completes only after all chunks are confirmed.
- `DELETE /v1/uploads/{id}` — aborts an unfinished upload; cannot delete a completed snapshot.

The local allowlist includes Vite (`http://localhost:5173`, `http://127.0.0.1:5173`) and Android Capacitor (`https://localhost`). The remote allowlist includes the production PWA (`https://starburst-recorder.pages.dev`) and Android Capacitor. The Electron `file://` origin is intentionally not allowed; a desktop network adapter is a separate follow-up.

In local mode, OTP request/verify use mock credentials; remote mode supports email OTP only. Other `/v1/*` calls require an OTP bearer session, apart from the local fake-data smoke token. Every `/v1/*` route returns `503` while `CLOUD_SYNC_MODE=disabled`. CORS only controls browser access; it does not authenticate a caller.

## Service inventory and migration

- The Worker is the only public API boundary. D1 stores snapshot and change-batch metadata, upload/part state, and conservative quota counters; object storage contains one independent ZIP object per completed archive.
- Object keys currently use `uploads/{accountId}/{snapshotId}.zip`. Keep this mapping and snapshot IDs when copying data between providers.
- Provider-specific request signing and object reads/writes belong in `src/objectStorage.js`. Local R2 is only a test binding; the remote config currently selects B2 but has no endpoint, bucket, or secrets.
- D1 tables include `snapshot_uploads`, `snapshot_upload_parts`, `cloud_change_batches`, `account_storage_usage`, and `monthly_storage_operations`. Local migrations add `cloud_accounts`, `otp_challenges`, `cloud_devices`, and `auth_sessions` for mock authentication, plus source/revision and recovery-slot guards. Production authentication and data routes remain disabled.
- For migration, pause writes, export D1 metadata, copy each full object by key, compare size and saved part hashes, run an isolated upload/list/manifest/download round trip, then switch the Worker. Keep the source objects and D1 until the owner verifies the destination. Never record secrets in this document.
- The concrete resource status, configuration names, route table, and migration checklist live in [`docs/CLOUD-SYNC.md`](../../docs/CLOUD-SYNC.md#6-服务结构与迁移记录).
