#!/bin/bash
# Rebuild the *separate* versioned full IDE package. Refuses overwrite.
set -euo pipefail
ext="$(cd "$(dirname "$0")/.." && pwd)"
original="$HOME/Applications/Noetfield Code - OSS.app"
dest="$HOME/Applications/Noetfield Code - OSS v0.4.app"
runtime="$HOME/Projects/noetfield-code-oss-local-chat-runtime/candidate-v04"
[[ -d "$original" && ! -e "$dest" && ! -e "$runtime" ]]
mkdir -p "$dest/Contents/MacOS" "$dest/Contents/Resources" "$runtime/profile/User" "$runtime/extensions/noetfield.noetfield-local-agent-0.4.0"
native="$dest/Contents/Resources/Noetfield Code - OSS Native.app"
ditto "$original" "$native"
target="$native/Contents/Resources/app/extensions/noetfield-local-agent"
[[ "$target" == "$native/Contents/Resources/app/extensions/noetfield-local-agent" ]]
# Remove only inherited extension in newly copied native bundle, never source app.
rm -rf "$target"
mkdir "$target"
for dir in "$target" "$runtime/extensions/noetfield.noetfield-local-agent-0.4.0"; do
 cp "$ext"/{extension.cjs,transport.cjs,local-chat.cjs,resident-mlx.cjs,coding-view.cjs,coding-workflow.cjs,modes-core.cjs,modes-view.cjs,package.json} "$dir/"
 cp -R "$ext/media" "$dir/"
done
cp "$ext/install/settings.json" "$runtime/profile/User/settings.json"
cp "$ext/install/keybindings.json" "$runtime/profile/User/keybindings.json"
cp "$ext/install/Info.plist" "$dest/Contents/Info.plist"
cp "$ext/install/launch-local-chat" "$dest/Contents/MacOS/launch-local-chat"
chmod +x "$dest/Contents/MacOS/launch-local-chat"
icon="$(find "$original/Contents/Resources" -maxdepth 1 -name '*.icns' | head -1)"
[[ -z "$icon" ]] || cp "$icon" "$dest/Contents/Resources/LocalChat.icns"
python3 "$ext/install/brand-native.py" "$native"
codesign --force --deep --sign - "$native"
codesign --force --sign - "$dest"
codesign --verify --deep --strict "$dest"
