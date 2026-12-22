#!/bin/bash
set -euo pipefail

digest=${1:?expected image digest}
[[ $digest =~ ^sha256:[a-f0-9]{64}$ ]]
[[ $# == 1 || ( $# == 2 && $2 == restore ) ]] || exit 2
host=${DEPLOY_HOST:?}
host=${host#https://}
host=${host#http://}
host=${host%/}
[[ -n $host && $host != *[[:space:]/@]* ]] || { echo 'Invalid DEPLOY_HOST' >&2; exit 2; }
body=$(mktemp)
trap 'rm -f "$body"' EXIT

public_ping() {
    local response
    response=$(curl -sS --max-time 5 --retry 2 --retry-delay 1 --retry-all-errors \
        -o "$body" -w '%{http_code}:%header{cache-control}' \
        https://kpshelkovo.online/api/v1/ping) || return 1
    [[ $response == 200:no-store ]] && jq -es '. == [{"status":"ok"}]' "$body" >/dev/null
}

# The server reads the verdict from this same session. EOF also triggers rollback.
coproc RELEASE {
    ssh -T -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10 \
        -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -p "${DEPLOY_PORT:-22}" \
        "${DEPLOY_USER:-deploy}@$host" "sudo -n -u kps-api -H /usr/local/lib/kps-api/release $digest${2:+ restore}"
}
pid=$RELEASE_PID
exec 3<&"${RELEASE[0]}" 4>&"${RELEASE[1]}"
confirmed=false
while IFS= read -r line <&3; do
    case "$line" in
        "READY $digest")
            if public_ping; then
                echo "CONFIRM $digest" >&4
            else
                echo 'Public API check failed' >&2
                echo REJECT >&4
            fi ;;
        "CONFIRMED $digest") confirmed=true ;;
        RESTORED\ *)
            echo "Server restored the previous image" >&2
            if public_ping; then
                echo "Public API check passed after rollback" >&2
            else
                echo "Public API check failed after rollback" >&2
            fi ;;
        STOPPED) echo "First release failed; both replicas stopped" >&2 ;;
    esac
done
wait "$pid"
[[ $confirmed == true ]]
echo "Both replicas confirmed: $digest"
