# Reliable Associate ERP — Backup, Restore & Storage Runbook

> **Safety Rule:** Never run a restore command against the production `DATABASE_URL`. Always test restores into a separate, isolated staging/test PostgreSQL database.

---

## 1. PostgreSQL Database Backup

### Full Backup (Schema + All Data)
Using PostgreSQL client tools (`pg_dump` v15+ matching Neon/PostgreSQL version):

```bash
export BACKUP_DATE="$(date +%Y-%m-%d_%H-%M-%S)"
pg_dump "$DATABASE_URL" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="reliable-associate-${BACKUP_DATE}.dump"
```

### Encrypt the Backup Before Off-Site Storage
```bash
# Encrypt using OpenSSL AES-256-CBC (store passphrase in a password manager / KMS)
openssl enc -aes-256-cbc -salt -pbkdf2 \
  -in "reliable-associate-${BACKUP_DATE}.dump" \
  -out "reliable-associate-${BACKUP_DATE}.dump.enc"

# Remove unencrypted dump after verifying encrypted file exists
rm -f "reliable-associate-${BACKUP_DATE}.dump"
```

### Recommended Backup Schedule
- **Daily** automated dump (retain 30 days).
- **Weekly** off-site copy (retain 12 weeks).
- **Pre-deployment / Pre-import** manual snapshot before any schema change or major bulk import.
- Enable **Neon Point-in-Time Restore (PITR)** if using Neon PostgreSQL in production.

---

## 2. Uploaded Files Backup (`./uploads` or `UPLOAD_DIR`)

Customer photos and company branding images are stored separately from PostgreSQL.

```bash
tar -czf "reliable-associate-uploads-${BACKUP_DATE}.tar.gz" -C "${UPLOAD_DIR:-./uploads}" .

# Encrypt before uploading to secure off-site storage
openssl enc -aes-256-cbc -salt -pbkdf2 \
  -in "reliable-associate-uploads-${BACKUP_DATE}.tar.gz" \
  -out "reliable-associate-uploads-${BACKUP_DATE}.tar.gz.enc"
rm -f "reliable-associate-uploads-${BACKUP_DATE}.tar.gz"
```

---

## 3. Restore Procedure (Staging / Recovery DB ONLY)

```bash
# 1. Decrypt backup
openssl enc -d -aes-256-cbc -pbkdf2 \
  -in "reliable-associate-YYYY-MM-DD.dump.enc" \
  -out "restore.dump"

# 2. Restore into a SEPARATE empty test/recovery database
pg_restore \
  --dbname="$TEST_DATABASE_URL" \
  --no-owner \
  --no-privileges \
  --clean --if-exists \
  "restore.dump"

# 3. Verify critical table counts
psql "$TEST_DATABASE_URL" -c "
  SELECT 'users' AS tbl, COUNT(*) FROM users
  UNION ALL SELECT 'branches', COUNT(*) FROM branches
  UNION ALL SELECT 'user_branches', COUNT(*) FROM user_branches
  UNION ALL SELECT 'customers', COUNT(*) FROM customers
  UNION ALL SELECT 'references', COUNT(*) FROM references
  UNION ALL SELECT 'feedback', COUNT(*) FROM feedback
  UNION ALL SELECT 'import_jobs', COUNT(*) FROM import_jobs;
"

# 4. Clean up decrypted file
rm -f "restore.dump"
```

---

## 4. Persistent File Storage Requirements

### Option A — Persistent VM / Docker Host
Mount a persistent volume so uploads survive container restarts/redeploys:
```yaml
volumes:
  - /var/lib/reliable-associate/uploads:/app/uploads
environment:
  - UPLOAD_DIR=/app/uploads
```

### Option B — Serverless / Multi-Instance (Vercel, etc.)
Configure an external object storage provider before migrating `src/lib/storage.ts`. Required environment variables (example for S3 / Cloudflare R2):
- `STORAGE_PROVIDER=s3` (or `r2` / `vercel-blob`)
- `S3_BUCKET=<private-bucket-name>`
- `S3_REGION=<region-or-auto>`
- `S3_ENDPOINT=<r2-endpoint-if-using-r2>`
- `S3_ACCESS_KEY_ID=<key>`
- `S3_SECRET_ACCESS_KEY=<secret>`

> Keep the bucket **PRIVATE**. Serve customer photos strictly through `/api/files/[...path]` so `STAFF` ownership checks remain enforced. Never delete old local uploads until migration is verified.

---

## 5. Manual Restore Verification Checklist
- [ ] Separate test database provisioned (`TEST_DATABASE_URL` ≠ production `DATABASE_URL`).
- [ ] Latest encrypted `.dump.enc` decrypted and restored cleanly.
- [ ] Row counts match production for `users`, `branches`, `user_branches`, `customers`, `references`, `feedback`.
- [ ] Sample customer profile, references, and `assignedToUserId` verified.
- [ ] Uploaded photos extracted to test `UPLOAD_DIR` and verified readable.
- [ ] Decrypted temporary files securely deleted.
