# ops/

`s3-backup-bucket-policy.json` is the bucket policy for the off-site backup bucket
(docs/DB_ENCRYPTION_PLAN.md Phase F, docs/KEY_MANAGEMENT_RUNBOOK.md §7). Replace
`BACKUP_BUCKET_NAME`, `REGION`, `ACCOUNT_ID` and `BACKUP_KMS_KEY_ID`, then:

    aws s3api put-bucket-versioning --bucket <bucket> --versioning-configuration Status=Enabled
    aws s3api put-object-lock-configuration --bucket <bucket> \
      --object-lock-configuration '{"ObjectLockEnabled":"Enabled","Rule":{"DefaultRetention":{"Mode":"COMPLIANCE","Days":35}}}'
    aws s3api put-bucket-encryption --bucket <bucket> --server-side-encryption-configuration \
      '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"aws:kms","KMSMasterKeyID":"<key arn>"},"BucketKeyEnabled":true}]}'
    aws s3api put-public-access-block --bucket <bucket> --public-access-block-configuration \
      BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
    aws s3api put-bucket-policy --bucket <bucket> --policy file://ops/s3-backup-bucket-policy.json

Object Lock must be enabled when the bucket is created (`--object-lock-enabled-for-bucket`).
Apply the policy last: it denies `PutBucketPolicy` to everyone except the break-glass role.

The backup IAM user needs only `s3:PutObject`, `s3:ListBucket` (on the `pgbackrest/` and
`db/` prefixes, for `aws s3 sync`) and `kms:GenerateDataKey` on the backup key.

`RequireSseKms` uses `...IfExists`: an upload without an encryption header gets the
bucket's default SSE-KMS key; an upload asking for anything other than `aws:kms`
(e.g. `AES256`) or another KMS key is denied.
