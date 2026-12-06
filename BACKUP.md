# Backup and recovery

The dashboard code and blank templates are reproducible from Git. The private operational inputs are not.

## What must be backed up

- `.env` values as a password-manager entry, never as a repository file.
- Reviewed files under the ignored `custom/` directory, including registration, student, rename, and administrative workbooks.
- A small operation record for each mutating command: command name, input workbook SHA-256, target environment, start/end time, result, and associated database backup identifier.

## Schedule and recovery

- Copy a workbook before and after every administrative batch. Deduplicate by SHA-256.
- Save environment changes immediately in the password manager.
- Before restoring or rerunning a workbook, parse it read-only, confirm its hash and intended environment, and ensure a current Server database backup exists.
- Build `web/` from Git; do not back up `node_modules` or generated `public/` assets.

Dashboard scripts can mutate MySQL and object storage. A workbook backup does not replace the Server database backup or COS object versioning.

## Automation interface

For legacy deployments using JSON configuration, pass `--config <private-config.json>`; it is collected as `payload/config.json`. The coordinator accepts the corresponding `COMPASS_KIDS_DASHBOARD_CONFIG` path.

Create a new snapshot with `node ops/backup/export.js --output <new-directory> --custom-dir <private-workbooks> --env-file <private-env>`. Both private inputs are optional so an environment with no operational data can still produce a valid empty-state manifest. Validate it with `node ops/backup/verify.js --input <snapshot>` before encryption or upload. The exporter refuses to reuse an existing output directory.

`node ops/backup/restore.js --input <snapshot> --output <new-directory>` performs verification and restores files only into a new isolated directory. It never executes a workbook or writes to MySQL/COS.
