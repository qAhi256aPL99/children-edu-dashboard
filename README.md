# Compass Kids Dashboard Tools

历史来源、功能演进、整合基线与来源对应见 [HISTORY.md](HISTORY.md)；机器可读关系见 [history/lineage.json](history/lineage.json)。

Standalone administrative scripts extracted from the Compass Kids service
repository. These scripts are intentionally distributed without production
credentials, customer spreadsheets, certificates, or other private data.

## Setup

```sh
npm ci
cp .env.example .env
# Fill in credentials only in the local environment.
npm run check
```

Node.js 22 or newer is required because the recovered command set contains both CommonJS and syntax-detected ES modules.

## Web dashboard

The current React dashboard is self-contained under `web/` and uses the API at the same origin in production. For local development, Vite proxies `/login` and `/api` to `http://localhost:80`.

```sh
cd web
npm ci
npm run build
npm run dev
```

The production build is written to the repository-level ignored/generated `public/` directory. The API server is an external service configured by deployment origin or the Vite proxy; no files from the Server repository are imported.

The scripts expect a compatible Compass Kids database schema. Review every
query and run against a backup or staging database before production use.

## Commands

- `npm run register` imports registrations from a local workbook.
- `npm run delete-resources` removes matching resource files from object storage.
- `npm run rename-lessons` updates lesson names and numbers from a local workbook.
- `npm run import-prereview-videos` imports local preview/homework videos and
  writes their resource metadata.

Input workbooks are deliberately not included. Place reviewed, private
workbooks at the local paths expected by the scripts; those paths are ignored
by Git.

## Historical resource importer

The original server repository also contained a root-level `temp.js`. It was a
one-off content-import script, not part of the API server or the crawler. It
read local `.mp4`/`.mov` files, generated content-addressed names, copied them
to static storage, and wrote preview/homework metadata to
`vapp_prereview_getprereviewresource`.

The original file is intentionally not included here because it embeds
production resource paths, lesson identifiers, and destructive local-directory
cleanup. The sanitized version is included as
`src/importPrereviewVideos.js`; all deployment-specific values must be supplied
through local environment variables.

## Security

Never commit `.env`, database exports, customer spreadsheets, object-storage
keys, session credentials, or production URLs. Use GitHub secret scanning and
review the complete diff before publishing.

This repository does not require files from the reconstruction workspace, frozen archive, or another Compass Kids repository. MySQL, Tencent COS, local input workbooks, and the Server HTTP API are explicit external runtime inputs.
