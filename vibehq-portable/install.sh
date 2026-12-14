#!/bin/bash
# ============================================================
# VibeHQ Portable Installer
# Sets up the VibeHQ team on a new machine
# ============================================================

set -e

echo ""
echo "🚀 VibeHQ Portable Installer"
echo "================================"
echo ""

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
INSTALL_DIR="${1:-$SCRIPT_DIR}"

echo "📁 Install directory: $INSTALL_DIR"
echo ""

# --- Detect OS ---
OS="$(uname -s)"
echo "OS detected: $OS"
if [ "$OS" = "Darwin" ]; then
    LAUNCH_SCRIPT="launch-poirot.sh"
    echo "  Using iTerm2 launcher (macOS)"
else
    LAUNCH_SCRIPT="launch-poirot-linux.sh"
    echo "  Using tmux launcher (Linux)"
fi
echo ""

# --- Check prerequisites ---
echo "🔍 Checking prerequisites..."

check_cmd() {
    if command -v "$1" &>/dev/null; then
        echo "  ✅ $1 found: $(command -v "$1")"
        return 0
    else
        echo "  ❌ $1 not found"
        return 1
    fi
}

MISSING=0
check_cmd node || MISSING=1
check_cmd npm || MISSING=1
check_cmd claude || { echo "     Install: npm install -g @anthropic-ai/claude-code"; MISSING=1; }
check_cmd kimi || { echo "     Install: npm install -g kimi (or adjust vibehq.config.json to use claude for all agents)"; MISSING=1; }

# Check tmux on Linux
if [ "$OS" != "Darwin" ]; then
    check_cmd tmux || { echo "     Install: sudo apt install tmux"; MISSING=1; }
fi

if [ "$MISSING" -eq 1 ]; then
    echo ""
    read -p "⚠️  Some prerequisites missing. Continue anyway? (y/N): " cont
    [[ "$cont" =~ ^[Yy]$ ]] || exit 1
fi
echo ""

# --- Install hub dependencies ---
echo "📦 Installing VibeHQ Hub dependencies..."
cd "$INSTALL_DIR/vibehq-hub"
npm install
echo "  ✅ Hub dependencies installed"
echo ""

# --- Make binaries available ---
echo "🔗 Setting up VibeHQ commands..."
HUB_BIN="$INSTALL_DIR/vibehq-hub/bin"
if [[ ":$PATH:" != *":$HUB_BIN:"* ]]; then
    echo "  Adding $HUB_BIN to PATH"
    SHELL_RC="$HOME/.zshrc"
    [ -f "$HOME/.bashrc" ] && [ ! -f "$HOME/.zshrc" ] && SHELL_RC="$HOME/.bashrc"
    echo "" >> "$SHELL_RC"
    echo "# VibeHQ" >> "$SHELL_RC"
    echo "export PATH=\"$HUB_BIN:\$PATH\"" >> "$SHELL_RC"
    export PATH="$HUB_BIN:$PATH"
    echo "  ✅ Added to $SHELL_RC (restart shell or run: source $SHELL_RC)"
else
    echo "  ✅ Already in PATH"
fi
echo ""

# --- Update paths in config ---
echo "🔧 Updating paths in configuration..."
TEAM_DIR="$INSTALL_DIR/team"

# Update vibehq.config.json with current paths
sed -i.bak "s|\"cwd\":.*|\"cwd\": \"$TEAM_DIR\",|g" "$TEAM_DIR/vibehq.config.json"
rm -f "$TEAM_DIR/vibehq.config.json.bak"
echo "  ✅ vibehq.config.json paths updated"

# Update launch script with current paths
sed -i.bak "s|^CWD=.*|CWD=\"$TEAM_DIR\"|g" "$TEAM_DIR/launch-poirot.sh"
rm -f "$TEAM_DIR/launch-poirot.sh.bak"
echo "  ✅ launch-poirot.sh paths updated"
echo ""

# --- Setup memory directory ---
echo "📝 Setting up memory..."
MEMORY_SRC="$INSTALL_DIR/memory"
if [ -d "$MEMORY_SRC" ]; then
    # Claude Code stores memory based on project path
    CLAUDE_MEMORY_DIR="$HOME/.claude/projects/$(echo "$TEAM_DIR" | sed 's|/|-|g; s|^-||')/memory"
    mkdir -p "$CLAUDE_MEMORY_DIR"
    cp -r "$MEMORY_SRC"/* "$CLAUDE_MEMORY_DIR/" 2>/dev/null || true
    echo "  ✅ Memory copied to $CLAUDE_MEMORY_DIR"
else
    echo "  ⏭  No memory directory found (fresh install)"
fi
echo ""

# --- Setup .env ---
echo "🔑 Configuring environment..."
ENV_FILE="$TEAM_DIR/.env"
if [ ! -f "$ENV_FILE" ]; then
    if [ -f "$TEAM_DIR/.env.example" ]; then
        cp "$TEAM_DIR/.env.example" "$ENV_FILE"
        echo "  ✅ Created .env from .env.example"
        echo "  ⚠️  Edit $ENV_FILE to add your Telegram tokens"
    fi
else
    echo "  ✅ .env already exists"
fi
echo ""

# --- Summary ---
echo "================================"
echo "✅ Installation complete!"
echo ""
echo "📋 Next steps:"
echo "  1. Edit $TEAM_DIR/.env with your Telegram bot token and chat ID"
if [ "$OS" = "Darwin" ]; then
echo "  2. Restart your shell: source ~/.zshrc"
else
echo "  2. Restart your shell: source ~/.bashrc"
fi
echo "  3. Launch the team: bash $TEAM_DIR/$LAUNCH_SCRIPT"
echo ""
echo "📂 Directory structure:"
echo "  $INSTALL_DIR/"
echo "  ├── vibehq-hub/     # The engine"
echo "  ├── team/            # Config, prompts, launch script"
echo "  ├── memory/          # PM memory (copied to ~/.claude/)"
echo "  └── install.sh       # This script"
echo ""
