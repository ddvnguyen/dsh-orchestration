# @hydra/dsh-hydra-skin

Hydra Fleet skin for DSH — optimized UI with context ring toggle, trajectory enhancements, and compact stats.

## Features

### 1. Context Ring Toggle
- **Click** the context ring to toggle between Chat ↔ Trajectory views
- **Hover** to see the breakdown panel (system/tools/messages)
- No duplicate icons — uses DSH's built-in context ring

### 2. Hidden Tabs
- Chat/Trajectory tabs in the header are hidden
- Use the context ring to switch views instead
- Cleaner, more focused UI

### 3. Trajectory Enhancements
- Context progress bar shows system/tools/messages breakdown
- Tool rows display runtime next to characters count
- Format: `characters: 1234 (5.6s)` or `characters: 124 (56s)`

### 4. Compact Stats
- Stats line in composer dock is more compact
- Shows fleet context size at a glance

## Installation

### From the repository (development)

```bash
cd /mnt/WorkDisk/Workplace/dsh-orchestration
dsh plugin --profile web add link:$(pwd)/skins/dsh-hydra-skin
```

### Activate the skin

1. Open DSH Web UI
2. Go to Settings → Skin Center
3. Select "Hydra Fleet" from the list

Or use the CLI:

```bash
dsh-skin use hydra
```

## Architecture

This skin follows the DSH skin v2 contract:

- `skin.json` — Manifest with metadata
- `skin.css` — Main stylesheet (CSS variables, overrides)
- `patches.css` — Additional CSS patches with skin-specific selectors
- `hooks.mjs` — JavaScript runtime hooks (DOM manipulation, event listeners)

### Key Design Decisions

1. **No duplicate components** — Uses DSH's built-in context ring and enhances it
2. **DOM-based interception** — Follows dsh-pet/dsh-task-board pattern
3. **Clean disposal** — All effects are reversible via `ctx.onCleanup()`
4. **No store access** — Uses DOM tab clicking instead of React store

## File Structure

```
skins/dsh-hydra-skin/
├── skin.json          # Manifest
├── skin.css           # Main stylesheet
├── patches.css        # CSS patches
├── hooks.mjs          # Runtime hooks
├── package.json       # Package metadata
├── README.md          # This file
└── preview/           # Preview images
    ├── light.png
    └── dark.png
```

## Development

To modify the skin:

1. Edit `skin.css` for CSS changes
2. Edit `hooks.mjs` for runtime behavior
3. Test by activating the skin in DSH Web UI
4. Changes apply immediately (no rebuild needed for CSS)

## License

MIT
