#!/usr/bin/env bash
set -eu
superset db upgrade
if ! superset fab list-users | grep -Eq 'username:[[:space:]]*admin([[:space:],|]|$)'; then
  superset fab create-admin --username admin --firstname Fraud --lastname Shield --email admin@localhost.local --password "$ADMIN_PASSWORD"
fi
superset init
python /init/dashboard.py
trap 'rm -f /tmp/fraudshield-charts.zip' EXIT
superset import-dashboards -p /tmp/fraudshield-charts.zip -u admin
rm -f /tmp/fraudshield-charts.zip
trap - EXIT
# The demo uses SQLite metadata, so requests that write logs run serially.
exec gunicorn -b 0.0.0.0:8088 -w 1 --threads 1 --timeout 120 'superset.app:create_app()'
