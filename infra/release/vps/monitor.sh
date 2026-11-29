#!/usr/bin/env bash
# Host-side monitoring for the single-VPS deployment. Run every 5 minutes from root's crontab:
#   */5 * * * * /opt/atlas-src/infra/release/vps/monitor.sh >> /var/log/atlas-monitor.log 2>&1
# Alerts are emailed with the same SMTP URL as the application (secrets/smtp-url), to
# ALERT_EMAIL from atlas.env. Repeated alerts for the same problem are sent at most hourly.
set -uo pipefail

ATLAS_HOME="${ATLAS_HOME:-/opt/atlas}"
# Compose project (containers are named <project>-<service>-1). Local staging uses atlas-staging.
ATLAS_PROJECT="${ATLAS_PROJECT:-atlas-release}"
# Local testing only: extra curl options (e.g. -k for local certificates) and an SMTP URL override.
read -r -a CURL_OPTS <<<"${MONITOR_CURL_OPTS:-}"
# atlas.env is a Docker Compose env file, not shell syntax (MAIL_FROM contains "<"), so the
# few values needed here are parsed instead of sourced.
env_value() {
  sed -n "s/^$1=//p" "$ATLAS_HOME/atlas.env" | tail -n 1 | sed -E "s/^\"(.*)\"$/\1/; s/^'(.*)'$/\1/"
}
SHOP_DOMAIN="$(env_value SHOP_DOMAIN)"
SELLER_DOMAIN="$(env_value SELLER_DOMAIN)"
SHOP_URL="$(env_value CUSTOMER_WEB_ORIGIN)"
SELLER_URL="$(env_value SELLER_WEB_ORIGIN)"
ALERT_EMAIL="$(env_value ALERT_EMAIL)"
MAIL_FROM="$(env_value MAIL_FROM)"
# Suspicious-activity thresholds: the environment, else atlas.env, else the defaults below.
MAX_FAILED_SIGNINS="${MONITOR_MAX_FAILED_SIGNINS:-$(env_value MONITOR_MAX_FAILED_SIGNINS)}"
MAX_BLOCKED="${MONITOR_MAX_BLOCKED:-$(env_value MONITOR_MAX_BLOCKED)}"
[[ "$MAX_FAILED_SIGNINS" =~ ^[0-9]+$ ]] || MAX_FAILED_SIGNINS=30
[[ "$MAX_BLOCKED" =~ ^[0-9]+$ ]] || MAX_BLOCKED=100
if [ -z "$SHOP_DOMAIN" ] || [ -z "$SELLER_DOMAIN" ]; then
  echo "$(date -u +%FT%TZ) PROBLEM: cannot read SHOP_DOMAIN/SELLER_DOMAIN from $ATLAS_HOME/atlas.env"
  exit 2
fi
STATE_DIR="$ATLAS_HOME/monitor"
mkdir -p "$STATE_DIR"
problems=()

check_url() { # name url
  local code
  code="$(curl -s ${CURL_OPTS[@]+"${CURL_OPTS[@]}"} -o /dev/null -m 15 -w '%{http_code}' "$2" || echo 000)"
  [ "$code" = 200 ] || problems+=("$1 returned HTTP $code ($2)")
}
check_url "Shop" "${SHOP_URL:-https://$SHOP_DOMAIN}/"
check_url "Seller Center" "${SELLER_URL:-https://$SELLER_DOMAIN}/login"

# Containers: every service must be running, and healthy where a healthcheck exists.
while read -r name state health; do
  [ "$state" = running ] || problems+=("container $name is $state")
  [ -z "$health" ] || [ "$health" = healthy ] || problems+=("container $name is $health")
done < <(docker ps -a --filter "label=com.docker.compose.project=$ATLAS_PROJECT" \
  --format '{{.Names}} {{.State}} {{if .Status}}{{.Status}}{{end}}' \
  | awk '{h=""; if (match($0,/\((healthy|unhealthy|health: starting)\)/)) h=substr($0,RSTART+1,RLENGTH-2); print $1, $2, h}' \
  | grep -v 'migrate-run')

# API readiness (database reachable) from inside the API container.
docker exec "$ATLAS_PROJECT-api-1" node -e \
  "fetch('http://127.0.0.1:3000/health/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" \
  || problems+=("API readiness check failed (database unreachable?)")

# One number from the database. PostgreSQL asks for the owner password even on its local
# socket (scram-sha-256).
db_count() {
  docker exec -e PGPASSWORD="$(cat "$ATLAS_HOME/secrets/postgres-owner-password" 2>/dev/null)" \
    "$ATLAS_PROJECT-postgres-1" psql -U atlas_owner -d atlas -tAc "$1" 2>/dev/null | tr -d '[:space:]'
}

# Order emails (new order, status, reminders) that failed or have waited over 30 minutes.
stuck="$(db_count "SELECT count(*) FROM platform.outbox_events WHERE delivery_state = 'FAILED' OR (delivery_state = 'PENDING' AND occurred_at < now() - interval '30 minutes')")"
if ! [[ "$stuck" =~ ^[0-9]+$ ]]; then
  problems+=("could not read the email outbox from the database")
elif [ "$stuck" != 0 ]; then
  problems+=("$stuck order email(s) failed or stuck in the outbox")
fi

# Disk space.
used="$(df -P / | awk 'NR==2 {gsub("%","",$5); print $5}')"
[ "${used:-0}" -lt 85 ] || problems+=("root disk ${used}% full")

# Backups: newest database dump must be younger than 26 hours.
latest="$(find "$ATLAS_HOME/backups" -name 'atlas-*.dump' -mmin -1560 | head -1)"
[ -n "$latest" ] || problems+=("no database backup in the last 26 hours")

# Error spike: more than 20 error-level API log lines in 5 minutes.
errors="$(docker logs --since 5m "$ATLAS_PROJECT-api-1" 2>&1 | grep -c '"level":50' || true)"
[ "${errors:-0}" -le 20 ] || problems+=("API logged $errors errors in 5 minutes")

# Suspicious activity. Password guessing: refused sign-ins and password confirmations on
# existing accounts (the audit log; accounts lock after 5). Scanning or abuse: requests the
# proxy answered with 403 (refused) or 429 (rate limited). Thresholds can be tuned in atlas.env.
denied="$(db_count "SELECT count(*) FROM platform.audit_events WHERE outcome = 'DENIED' AND action LIKE 'identity.%' AND occurred_at > now() - interval '15 minutes'")"
if ! [[ "$denied" =~ ^[0-9]+$ ]]; then
  problems+=("could not read the audit log from the database")
elif [ "$denied" -gt "$MAX_FAILED_SIGNINS" ]; then
  problems+=("$denied failed sign-ins or password checks in 15 minutes (password guessing?)")
fi
blocked="$(docker logs --since 5m "$ATLAS_PROJECT-caddy-1" 2>&1 | grep -cE '"status":(403|429)[,}]' || true)"
[ "${blocked:-0}" -le "$MAX_BLOCKED" ] \
  || problems+=("$blocked requests refused or rate-limited in 5 minutes (scanning or abuse?)")

stamp="$(date -u +%FT%TZ)"
if [ ${#problems[@]} -eq 0 ]; then
  [ -f "$STATE_DIR/alerting" ] && rm -f "$STATE_DIR/alerting" && echo "$stamp recovered"
  exit 0
fi
for problem in "${problems[@]}"; do echo "$stamp PROBLEM: $problem"; done

# Throttle: one email per hour while problems persist.
if [ -f "$STATE_DIR/alerting" ] && [ -n "$(find "$STATE_DIR/alerting" -mmin -60)" ]; then exit 1; fi
touch "$STATE_DIR/alerting"
smtp="${MONITOR_SMTP_URL:-$(cat "$ATLAS_HOME/secrets/smtp-url" 2>/dev/null)}"
if [ -z "$smtp" ] || [ -z "${ALERT_EMAIL:-}" ]; then
  echo "$stamp alert not emailed: set ALERT_EMAIL in atlas.env and secrets/smtp-url"
  exit 1
fi
from="$(sed -E 's/.*<([^>]+)>.*/\1/' <<<"${MAIL_FROM:-no-reply@$SHOP_DOMAIN}")"
creds="$(sed -E 's#^smtps?://([^@]+)@.*#\1#' <<<"$smtp")"
host="$(sed -E 's#^(smtps?)://[^@]+@#\1://#' <<<"$smtp")"
{
  printf 'From: %s\nTo: %s\nSubject: [Atlas DZ] %d problem(s) on %s\n\n' \
    "$from" "$ALERT_EMAIL" "${#problems[@]}" "$(hostname)"
  printf -- '- %s\n' "${problems[@]}"
} | curl -s ${CURL_OPTS[@]+"${CURL_OPTS[@]}"} --ssl-reqd --url "$host" --user "$(printf '%b' "${creds//%/\\x}")" \
  --mail-from "$from" --mail-rcpt "$ALERT_EMAIL" --upload-file - \
  || echo "$stamp alert email failed"
exit 1
