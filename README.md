# entdb

Web frontend for the Entitlement Database — browse iOS and macOS entitlements across OS versions.

## Features

- Browse entitlement keys by OS version
- Search binaries by entitlement key
- Compare entitlements across versions with diff view
- View version history for individual binaries

## Technical Details

Built as a static Next.js site deployed to GitHub Pages.

It reads precomputed JSON records from [entdb-data](https://github.com/ChiChou/entdb-data): one file per build, plus key and binary records packed into 256 shards per kind, so every query is one or two whole-file fetches. Binaries' entitlements are stored as deduplicated key/value pairs that rebuild the original XML byte for byte (`src/lib/engine/plist-xml.ts`).

## Related Repositories

| Repository | Description |
|------------|-------------|
| [entdb-indexer](https://github.com/ChiChou/entdb-indexer) | Crontab workflow to discover and index firmware |
| [entdb-data](https://github.com/ChiChou/entdb-data) | Raw entitlement data repository |

## Development

```bash
npm install
npm run dev
```

## License

MIT
