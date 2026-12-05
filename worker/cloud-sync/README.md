# Cloud Sync Worker Pilot

This is an isolated Worker for transferring ZIP snapshots to a private R2 bucket. Its upload protocol has only been exercised locally. It does not change the existing Pages site or Web Push Worker.

## Safety boundary

- `CLOUD_SYNC_MODE` defaults to `disabled`. Every data endpoint returns `503` unless explicitly enabled for local development.
- The only implemented authentication is a local bearer token from `.dev.vars`. Phone OTP, real account sessions, and device registration are not implemented. The remote configuration has no public route and keeps data APIs disabled. Never run local mode against remote bindings or use real diary data.
- The prototype receives snapshot objects but does not yet assign/rotate the seven recovery slots, download or restore a snapshot, or connect to the app UI.
- A remote pilot D1 database exists in Cloudflare's APAC location with only the `0001_upload_protocol.sql` schema applied; it has no user records. The Worker is deployed with no public targets, no R2 binding, no Cron, and `CLOUD_SYNC_MODE=disabled`. The location is a hint, not a data residency guarantee. No R2 bucket has been created. The checked-in D1 ID identifies this pilot database.

## Upload flow

1. The caller creates the archive locally and supplies its byte length and ordered SHA-256 digest for each 8 MiB part.
2. `POST /v1/uploads` reserves storage through a D1 trigger before asking R2 to start a multipart upload.
3. `PUT /v1/uploads/{id}/parts/{number}` checks the exact part size and SHA-256 before writing it. A previously confirmed identical part returns its existing ETag without another R2 write.
4. `POST /v1/uploads/{id}/complete` requires every part, reconciles an already-completed R2 object after a lost response, checks final size and manifest metadata, then commits the storage reservation.
5. Failed or abandoned multipart uploads do not replace completed objects. The hourly cleanup attempts to abort expired multipart uploads; R2 also expires unfinished multipart uploads after seven days.

The manifest digest commits to the total byte length, fixed part size, and ordered list of part digests. The Worker verifies each part. ZIP CRC32 remains the archive reader's responsibility during restore; the multipart ETag is not treated as a whole-file SHA-256.

## Conservative project caps

- 5 GiB total stored plus reserved bytes, across this Cloudflare account.
- 500,000 Class A operations and 5,000,000 Class B operations per UTC month.
- Every R2 read/write operation is counted before the R2 call. If D1 cannot update the counter, the request fails closed and does not call R2.
- The Cloudflare account's R2 is reserved for this project. The application limits are not Cloudflare billing limits; do not enable remote use until actual account billing behavior and usage accounting have been reviewed.

## Local development and smoke check

From the repository root, copy `.dev.vars.example` to `.dev.vars` inside this directory and replace the placeholder with a long random local-only token. For an isolated smoke check, use the local-only Wrangler config and a dedicated ignored state directory rather than the default Wrangler state:

```powershell
npm exec -- wrangler d1 migrations apply starburst-cloud-sync-local --local --config worker/cloud-sync/wrangler.local.jsonc --persist-to .local/cloud-sync-smoke/state
npm exec -- wrangler dev --config worker/cloud-sync/wrangler.local.jsonc --persist-to .local/cloud-sync-smoke/state --ip 127.0.0.1 --port 8792
$env:CLOUD_SYNC_TEST_TOKEN = '<the same local-only token from .dev.vars>'
node worker/cloud-sync/test/local-upload-smoke.mjs
```

The smoke check creates a synthetic ZIP in memory and exercises checksum rejection, same-part retry, completion, cancellation, and quota release. It never reads app data. Stop Wrangler after the check. The local D1 and R2 state stays under the ignored `.local/` or `.wrangler/` directory. Do not add `.dev.vars` or local runtime state to Git.

## Current endpoints

- `GET /health` — reports whether local mode is enabled; contains no account or user data.
- `GET /v1/quota` — local pilot usage and caps.
- `POST /v1/uploads` — JSON body: `{ "slot": "instant", "byteLength": 123, "partSha256": ["<64 lowercase hex chars>"] }`.
- `PUT /v1/uploads/{id}/parts/{number}` — raw bytes and `X-Chunk-SHA256` header.
- `GET /v1/uploads/{id}` — upload status.
- `POST /v1/uploads/{id}/complete` — completes only after all chunks are confirmed.
- `DELETE /v1/uploads/{id}` — aborts an unfinished upload; cannot delete a completed snapshot.

All `/v1/*` calls require `Authorization: Bearer <LOCAL_DEV_TOKEN>` and remain disabled outside local mode.
