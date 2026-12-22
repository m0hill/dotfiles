export ZSH="$HOME/.oh-my-zsh"

alias assume=". assume"
alias ga='git add .'
alias gs='git status -sb'
alias gsw='git switch'
alias gpu='git push'
alias gpo='git push -u origin HEAD'
alias gsr='git reset --soft HEAD~1'
alias gca='git commit --amend --no-edit'
alias gcm='git commit -m'
alias gl='git log --graph --pretty="%Cred%h%Creset -%C(auto)%d%Creset %s %Cgreen(%ar) %C(bold blue)<%an>%Creset"'
# Vanilla pi: built-in tools only, no skills/MCP/extensions/context files.
alias piv='pi --model abliteration/abliterated-model-large-flash --no-skills --no-mcp --no-extensions --no-prompt-templates --no-context-files --tools read,bash,edit,write'

[ -f "$HOME/.config/secrets.zsh" ] && source "$HOME/.config/secrets.zsh"

[[ -f "$HOME/.atuin/bin/env" ]] && source "$HOME/.atuin/bin/env"

ZSH_THEME=""

# Keep completion setup local to this shell instead of exporting Oh My Zsh's
# paths to children. Add Homebrew completions for non-login shells as well.
typeset +x FPATH
[[ -d /opt/homebrew/share/zsh/site-functions ]] && fpath=(/opt/homebrew/share/zsh/site-functions $fpath)

plugins=(
  zsh-completions
  zsh-autosuggestions
  zsh-syntax-highlighting
)
# Remind instead of prompting: the prompt swallows commands typed into new terminals.
zstyle ':omz:update' mode reminder
source "$ZSH/oh-my-zsh.sh"

# Apps such as T3 Code capture this shell's PATH once, outside any project, so give them shims,
# which pick each folder's version; a real terminal gets full activation.
if command -v mise >/dev/null; then
  if [[ -t 1 ]]; then eval "$(mise activate zsh)"; else eval "$(mise activate zsh --shims)"; fi
fi
command -v zoxide >/dev/null && eval "$(zoxide init zsh)"
command -v atuin >/dev/null && eval "$(atuin init zsh)"
command -v starship >/dev/null && eval "$(starship init zsh)"

# Homebrew Google Cloud CLI and optional SDK components.
if (( $+commands[brew] )); then
  gcloud_sdk="${HOMEBREW_PREFIX:-${commands[brew]:h:h}}/share/google-cloud-sdk"
  [[ -d "$gcloud_sdk/bin" ]] && path=("$gcloud_sdk/bin" "${(@)path:#$gcloud_sdk/bin}")
  [[ -f "$gcloud_sdk/completion.zsh.inc" ]] && source "$gcloud_sdk/completion.zsh.inc"
  unset gcloud_sdk
fi
