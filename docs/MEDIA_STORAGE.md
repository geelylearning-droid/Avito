# Content Studio media storage

## Layout and write protocol

Local media is stored under `CONTENT_STUDIO_MEDIA_DIR` (default:
`data/content-studio-media`). Each file key is constrained to
`<property-uuid>/<media-uuid>.(jpg|png|webp)`; user-supplied filenames never
become filesystem paths.

Uploads are written to a unique temporary file, flushed, and atomically renamed
to their final key before the PostgreSQL transaction commits its metadata row.
If the process stops after the rename but before the database commit, the file
is an orphan rather than a database row pointing to a partial file. Normal
request failures attempt immediate cleanup. A hard crash can still leave an
orphan until reconciliation.

Deletion commits the database row removal before unlinking the file. If unlink
fails, the API reports `cleanupPending: true`; reconciliation can remove the
orphan later. A missing file referenced by PostgreSQL is reported and is never
silently recreated.

## Reconciliation

Run:

```sh
npm run media:reconcile
```

The command requires `DATABASE_URL` and uses `CONTENT_STUDIO_MEDIA_DIR` when
set. It removes only unreferenced regular image files older than 24 hours.
Recent unreferenced files are retained to avoid racing an in-flight upload.
It reports database references whose files are missing and exits non-zero for
missing files or filesystem errors. It does not automatically delete database
rows or attempt to repair missing media.

Schedule this command during low traffic (for example, nightly). Do not run
multiple cleanup processes concurrently until deployment-level locking is
configured.

## Backup and restore

The PostgreSQL database and the media directory are a single logical dataset.
Back up both; a database-only backup cannot restore photo bytes. For a
consistent backup, pause uploads/deletions while taking the database backup
and filesystem snapshot, or use coordinated snapshots supported by the host.
Keep the database dump and media snapshot under the same backup identifier.

Restore both into an isolated environment first, then run
`npm run media:reconcile`. A successful reconciliation with zero missing
files and zero errors is a useful integrity check, but it does not replace
periodic restore drills. No automated backup provider or production restore
has been configured or verified by this change.

### Automated isolated restore drill

CI runs `npm run media:restore-drill`. It creates two uniquely named,
temporary PostgreSQL databases using the local `TEST_DATABASE_URL`, writes a
synthetic `listing_media` record and image, creates a custom-format
`pg_dump` plus a media-directory copy, removes the original media directory,
and restores both copies into the second database and a fresh directory. It
then verifies the restored metadata, exact image bytes, SHA-256 metadata, and
a zero-error `LocalMediaStorage.reconcile()` result. Both temporary databases
and all drill files are removed afterward.

The drill is deliberately restricted to a localhost database whose name
contains `test`; it never targets a production database. It validates the
database-plus-media backup/restore contract with a synthetic final-shape
`listing_media` table. It does not prove that a production backup provider,
persistent volume, deployment snapshot, or full production schema restore is
configured or working.
