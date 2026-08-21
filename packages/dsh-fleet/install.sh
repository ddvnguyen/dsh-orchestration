#!/bin/bash
# Install @hydra/dsh-fleet to a DSH profile
#
# Usage: ./install.sh [profile_path]
# Default profile path: $HOME/.dsh (PROD) or $HOME/dsh-test (TEST)

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROFILE_PATH="${1:-$HOME/.dsh}"
NODE_MODULES="$PROFILE_PATH/profiles/node_modules"

echo "Installing @hydra/dsh-fleet..."
echo "  Source: $SCRIPT_DIR"
echo "  Target: $NODE_MODULES/@hydra/dsh-fleet"

# Create node_modules directory if it doesn't exist
mkdir -p "$NODE_MODULES/@hydra"

# Remove existing installation if present
if [ -d "$NODE_MODULES/@hydra/dsh-fleet" ]; then
  echo "  Removing existing installation..."
  rm -rf "$NODE_MODULES/@hydra/dsh-fleet"
fi

# Copy the package
echo "  Copying package files..."
cp -r "$SCRIPT_DIR" "$NODE_MODULES/@hydra/dsh-fleet"

# Remove install script from installed copy
rm -f "$NODE_MODULES/@hydra/dsh-fleet/install.sh"

# Create symlinks for plugins (both @hydra/ and @deepseek-ai/ namespaces)
echo "  Creating plugin symlinks..."
for plugin in "$NODE_MODULES/@hydra/dsh-fleet/plugins"/*; do
  if [ -d "$plugin" ]; then
    plugin_name=$(basename "$plugin")
    
    # @hydra/ namespace symlink (matches fleet-web.patch.yml names)
    # e.g. fleet-agent → @hydra/dsh-fleet-agent
    hydra_name="@hydra/dsh-$plugin_name"
    ln -sf "$plugin" "$NODE_MODULES/$hydra_name"
    echo "    → $hydra_name"
    
    # Also create dsh-fleet-{name} name for backward compatibility
    compat_name="@hydra/dsh-fleet-$plugin_name"
    if [ "$hydra_name" != "$compat_name" ]; then
      ln -sf "$plugin" "$NODE_MODULES/$compat_name"
      echo "    → $compat_name"
    fi
    
    # @deepseek-ai/ namespace symlink (for DSH loader compatibility)
    # Map plugin names to DSH convention: ui-fleet-* → dsh-client-ui-fleet-*
    if [[ "$plugin_name" == ui-fleet-* ]]; then
      dsh_name="@deepseek-ai/dsh-client-$plugin_name"
    else
      dsh_name="@deepseek-ai/dsh-$plugin_name"
    fi
    mkdir -p "$NODE_MODULES/$(dirname "$dsh_name")"
    ln -sf "$plugin" "$NODE_MODULES/$dsh_name"
    echo "    → $dsh_name"
  fi
done

# Create symlinks for skins
echo "  Creating skin symlinks..."
for skin in "$NODE_MODULES/@hydra/dsh-fleet/skins"/*; do
  if [ -d "$skin" ]; then
    skin_name=$(basename "$skin")
    symlink_name="@hydra/dsh-$skin_name"
    ln -sf "$skin" "$NODE_MODULES/$symlink_name"
    echo "    → $symlink_name"
  fi
done

# NOTE: Plugin insertion is handled by the existing --patch flag in the
# systemd service (fleet-web.patch.yml), not by cordis.patch.yml in this package.
# This avoids duplicate loader entry IDs.

echo ""
echo "✅ @hydra/dsh-fleet installed successfully!"
echo ""
echo "To activate:"
echo "  1. Restart DSH: systemctl --user restart dsh-test.service"
echo "  2. Open DSH Web UI"
echo "  3. Go to Settings → Skin Center → Select 'Hydra Fleet'"
echo ""
echo "Or use the CLI:"
echo "  dsh-skin use hydra"
