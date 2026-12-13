[[ -x /opt/homebrew/bin/brew ]] && eval "$(/opt/homebrew/bin/brew shellenv)"

command -v mise >/dev/null && eval "$(mise activate zsh --shims)"
