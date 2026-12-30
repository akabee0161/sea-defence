# Sea Defence (sea-defence)

A tower defence game for ages 5 to 8: place octopuses, coral, and other friends, steer a swordfish, and protect the eggs from sharks, stage after stage.

*[日本語の README](README.md)*

▶ [Play](https://ankardo.com/play/sea-defence/) (phone in portrait or PC; free, with no ads or sign-up; in Japanese)

<img src="https://ankardo.com/screenshots/sea-defence/01.png" width="280" alt="Sea Defence">

## How to play

- Tap the sea to move the swordfish, and tap a shark to charge at it
- Go near a white dot to see which friend fits there, then tap to place it
- Press ▶ to let the sharks come
- The more eggs you protect, the more friends you can place next

## Development

Written in TypeScript with Vite. You need Node.js 22 or later.

```bash
npm ci
npm run dev     # development server
npm test        # tests
npm run lint    # lint
npm run build   # type check and build
```

| Path | Contents |
|---|---|
| `src/defs/`・`src/level/` | Data for stages, friends, and sharks, and the maps |
| `src/core/` | Game flow, tutorial, and saved progress |
| `src/entities/` | Behavior of friends, sharks, and eggs |
| `src/ui/`・`src/art/` | Screens and art |
| `pixel-asset-forge/` | Source of the pixel art and the export tool |

GitHub Actions publishes a preview when changes are merged to `develop`, and the live version when they are merged to `main`.

## Documentation (in Japanese)

- [Development guide](docs/development.md): detailed rules, and how to build and check the game
- [`CLAUDE.md`](CLAUDE.md): the rules Claude follows
