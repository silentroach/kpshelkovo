#!/bin/bash
set -euo pipefail

release=$(cd "$(dirname "$0")" && pwd)/release
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME=$tmp
state=$HOME/.local/state/kps-api
mkdir -p "$state"
repo=ghcr.io/silentroach/kpshelkovo/api
printf -v a '%064d' 1
printf -v b '%064d' 2
printf -v c '%064d' 3
printf -v d '%064d' 4

# Run release in a separate shell with no access to real deployment commands.
flock() { :; }
cosign() { :; }
systemctl() { :; }
sed() {
    [[ $* =~ sha256:[0-9a-f]{64} ]]
    echo "${BASH_REMATCH[0]}" > "$HOME/active"
}
curl() { echo '{"status":"ok"}'; }
podman() {
    case "$1 $2" in
        'image inspect') echo "${*: -1}" | cut -d: -f2 ;;
        'image exists'|pull*|run*) : ;;
        'inspect --type')
            local active
            active=$(<"$HOME/active")
            echo "true ${active#sha256:} $repo@$active" ;;
        'logs kps-worker') echo 'cleanup ok 0 0' ;;
        'ps -a') echo "$d" ;;
        'images --no-trunc') cat "$HOME/images"; [[ $failure != list ]] ;;
        'rmi --no-prune') echo "$*" >> "$HOME/deleted"; [[ $failure != remove ]] ;;
        *) echo "Unexpected podman $*" >&2; return 1 ;;
    esac
}
export -f flock cosign systemctl sed curl podman
export d failure=''

deploy() {
    local version=$1
    shift
    : > "$HOME/deleted"
    bash "$release" "sha256:$version" "$@" <<< "CONFIRM sha256:$version" > "$HOME/out" 2> "$HOME/err"
    grep -qx "CONFIRMED sha256:$version" "$HOME/out"
}

cat > "$HOME/images" <<EOF
$repo <none> sha256:$a sha256:$a
$repo <none> sha256:$b sha256:$b
$repo <none> sha256:$c sha256:$c
$repo <none> sha256:$d sha256:$d
$repo <none> sha256:$b sha256:${a:0:63}5
$repo tagged sha256:$a sha256:${a:0:63}6
$repo-other <none> sha256:$a sha256:${a:0:63}7
EOF

deploy "$b"
grep -q 'Warning:' "$HOME/err"
[[ ! -s $HOME/deleted ]]
check_cleanup() {
    deploy "$@"
    [[ $(<"$HOME/deleted") == "rmi --no-prune $repo@sha256:$a" ]]
}
check_cleanup "$c"
check_cleanup "$c"
check_cleanup "$b" restore

: > "$HOME/deleted"
if bash "$release" "sha256:$c" <<< REJECT > "$HOME/out"; then exit 1; fi
grep -qx "RESTORED sha256:$b" "$HOME/out"
[[ ! -s $HOME/deleted ]]

for failure in list remove; do
    deploy "$b"
    grep -q 'Warning:' "$HOME/err"
    if [[ $failure == list ]]; then
        [[ ! -s $HOME/deleted ]]
    else
        [[ -s $HOME/deleted ]]
    fi
done
failure=''
echo invalid > "$state/previous"
deploy "$b"
grep -q 'Warning:' "$HOME/err"
[[ ! -s $HOME/deleted ]]
