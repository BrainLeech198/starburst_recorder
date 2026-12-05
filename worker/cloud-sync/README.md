# Cloud Sync Worker Pilot

This isolated Worker transfers complete ZIP snapshots to private object storage. The selected remote adapter is Backblaze B2 through its S3-compatible API. The local upload smoke test continues to use Wrangler's local R2 emulator. Nothing in this pilot changes the existing Pages site or Web Push Worker.

## Safety boundary

- `CLOUD_SYNC_MODE` defaults to `disabled`. Every data endpoint returns `503` unless local development is explicitly enabled.
- The only implemented authentication is a local bearer token from `.dev.vars`. Phone OTP, real account sessions, and device registration are not implemented. Never run local mode against remote bindings or use real diary data.
- The remote config has no public route and keeps data APIs disabled. No B2 bucket or B2 credentials have been created/configured, and no user data has been uploaded.
- The remote D1 database has only migration `0001_upload_protocol.sql` applied and contains no user records. Migration `0002_generic_object_storage.sql` is forward-only and has only been prepared for local validation; do not apply it remotely until separately reviewed.
- The prototype does not assign/rotate the seven recovery slots, download or restore a snapshot, or connect to the app UI.

## Upload flow

1. The caller creates the ZIP locally and supplies its byte length and ordered SHA-256 digest for each 8 MiB part.
2. `POST /v1/uploads` reserves capacity in D1 before asking the configured object-storage adapter to start a multipart upload.
3. `PUT /v1/uploads/{id}/parts/{number}` checks exact part size and SHA-256 before writing it. A previously confirmed identical part returns its existing ETag without another provider write.
4. `POST /v1/uploads/{id}/complete` requires every part, reconciles an already-completed object after a lost response, checks final size and manifest metadata, then commits the capacity reservation in D1.
5. A new snapshot always uses a new object key. Failed or abandoned multipart uploads cannot replace a completed recovery point. The hourly cleanup attempts explicit aborts; a B2 bucket must also have a lifecycle rule that aborts incomplete multipart uploads after seven days. If cleanup or object validation is uncertain, the Worker keeps the reservation instead of claiming the bytes were removed.

The manifest digest commits to total byte length, fixed part size, and the ordered list of part digests. The Worker verifies each part. ZIP CRC32 remains the archive reader's responsibility during restore; a multipart ETag is not treated as a whole-file SHA-256.

## Object storage adapter

- `src/objectStorage.js` implements Backblaze B2's S3-compatible multipart protocol using `aws4fetch` and Workers Web Crypto.
- Remote configuration selects `OBJECT_STORAGE_PROVIDER=b2`; the Worker remains disabled and has no B2 secrets or bucket configuration yet. Later, endpoint, bucket, region, key ID, and application key must be added through reviewed Wrangler variables/secrets. Never put credentials in source control or a `VITE_*` variable.
- The local config selects the existing R2 emulator so the end-to-end upload smoke can run offline.
- D1 stores upload metadata, quota counters, and part hashes only. Each completed recovery point is one independent ZIP object; ZIP contents are not stored as rows or reconstructed from D1 chunks.
- Before enabling a B2 bucket, keep it private and configure a lifecycle rule for `AbortIncompleteMultipartUpload` after 7 days. B2 lifecycle processing is asynchronous, so the Worker also tries to abort explicitly and never releases a quota reservation after an uncertain abort.
- If final object size or metadata does not match the upload manifest, do not automatically delete it: S3-compatible deletion may retain a hidden version. Keep its D1 state and reservation for inspection.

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

The adapter unit test uses synthetic credentials and a mocked Fetch response. The HTTP smoke creates a synthetic ZIP in memory and tests checksum rejection, retry idempotence, completion, cancellation, and quota accounting. Neither test accesses a B2 account, remote Cloudflare resources, or app data. Stop Wrangler after the smoke check. Do not add `.dev.vars` or local runtime state to Git.

## Current endpoints

- `GET /health` — reports whether local mode is enabled; contains no account or user data.
- `GET /v1/quota` — local pilot usage and application limits.
- `POST /v1/uploads` — JSON body: `{ "slot": "instant", "byteLength": 123, "partSha256": ["<64 lowercase hex chars>"] }`.
- `PUT /v1/uploads/{id}/parts/{number}` — raw bytes and `X-Chunk-SHA256` header.
- `GET /v1/uploads/{id}` — upload status.
- `POST /v1/uploads/{id}/complete` — completes only after all chunks are confirmed.
- `DELETE /v1/uploads/{id}` — aborts an unfinished upload; cannot delete a completed snapshot.

All `/v1/*` calls require `Authorization: Bearer <LOCAL_DEV_TOKEN>` locally and remain disabled outside local mode.
