#!/bin/bash
# Install dsh-hydra-skin into the DSH profile
#
# Usage: ./install.sh [profile_path]
# Default profile path: $HOME/.dsh

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROFILE_PATH="${1:-$HOME/.dsh}"
SKINS_DIR="$PROFILE_PATH/skins"

echo "Installing dsh-hydra-skin..."
echo "  Source: $SCRIPT_DIR"
echo "  Target: $SKINS_DIR/dsh-hydra-skin"

# Create skins directory if it doesn't exist
mkdir -p "$SKINS_DIR"

# Remove existing installation if present
if [ -d "$SKINS_DIR/dsh-hydra-skin" ]; then
  echo "  Removing existing installation..."
  rm -rf "$SKINS_DIR/dsh-hydra-skin"
fi

# Copy the skin
echo "  Copying skin files..."
cp -r "$SCRIPT_DIR" "$SKINS_DIR/dsh-hydra-skin"

# Remove install script from installed copy
rm -f "$SKINS_DIR/dsh-hydra-skin/install.sh"

echo ""
echo "✅ dsh-hydra-skin installed successfully!"
echo ""
echo "To activate the skin:"
echo "  1. Open DSH Web UI"
echo "  2. Go to Settings → Skin Center"
echo "  3. Select 'Hydra Fleet'"
echo ""
echo "Or use the CLI:"
echo "  dsh-skin use hydra"
