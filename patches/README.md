# Dependency overrides

## Electron download dependency

`package.json` overrides `app-builder-lib`'s `@electron/get` dependency to 5.1.0.
This uses the newer downloader without the `got` → `cacheable-request` →
`http-cache-semantics` chain affected by GHSA-ch52-4w7c-c8xp. Version 5 requires
Node >=22.12.0; this project uses Node 24, which also supports its ESM exports
from electron-builder's CommonJS code. Review the override when updating
electron-builder; remove it when the upstream dependency uses version 5 or later.
