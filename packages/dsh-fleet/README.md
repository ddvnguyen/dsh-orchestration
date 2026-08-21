# @hydra/dsh-fleet

Fleet orchestration plugins for DeepSeek Harness — agent management, teams, budget, policy, and Hydra Fleet skin.

## What's Included

### Core Fleet Plugins

| Plugin | Description |
|--------|-------------|
| `fleet-agent` | Agent identity, profiles, admin API |
| `fleet-teams` | Teams, rooms, grants |
| `fleet-teams-ui` | Teams UI components |
| `fleet-board` | Fleet activity feed |
| `fleet-budget` | Budget management |
| `fleet-policy` | Policy enforcement |
| `fleet-settings` | Fleet settings UI |
| `fleet-schedule` | Heartbeat management |
| `fleet-datasource` | TEST/PROD data switching |

### UI Plugins

| Plugin | Description |
|--------|-------------|
| `ui-fleet-sidebar` | Fleet sidebar icons |
| `ui-fleet-settings` | Fleet settings panel |
| `ui-fleet-ui-overrides` | Context ring toggle, stats line |

### Hydra Fleet Skin

| Skin | Description |
|------|-------------|
| `dsh-hydra-skin` | Optimized UI with context ring toggle, trajectory enhancements |

## Installation

### Via dsh-market (recommended)

```bash
dsh plugin --profile web add @hydra/dsh-fleet
```

### From the repository (development)

```bash
cd /path/to/dsh-orchestration
dsh plugin --profile web add link:$(pwd)/packages/dsh-fleet
```

## Configuration

After installation, configure the fleet in Settings → Fleet Settings:

- **Agent registration**: Enable/disable auto-registration
- **Teams**: Configure team structure
- **Budget**: Set spending limits
- **Policy**: Define access controls
- **Data source**: Switch between TEST and PROD

## Hydra Fleet Skin

The package includes the Hydra Fleet skin with these features:

- **Context ring toggle**: Click the context ring to switch between Chat ↔ Trajectory views
- **Hidden tabs**: Chat/Trajectory tabs are hidden (use context ring instead)
- **Trajectory enhancements**: Context progress bar and tool runtime display
- **Compact stats**: Optimized stats line in composer dock

To activate the skin:

1. Open DSH Web UI
2. Go to Settings → Skin Center
3. Select "Hydra Fleet"

## Architecture

This package follows the DSH plugin bundle pattern:

- `cordis.patch.yml` — Inserts all plugins into the profile's layer stack
- `plugins/` — Individual plugin packages
- `skins/` — Skin packages
- `src/` — Package entry point (metadata only)

### Key Design Decisions

1. **Single package** — All fleet plugins bundled together for easy installation
2. **Skin included** — Hydra Fleet skin ships with the fleet
3. **Source-loaded** — Plugins are loaded from source, not pre-built
4. **Clean disposal** — All effects are reversible

## License

MIT
