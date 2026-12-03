#!/usr/bin/env bash
# Usage: tools/video/run-fresh.sh <demo|pitch> <port> <dbFile>   (env: FFMPEG, WORK, OUT, DECK)
# Stops any server on <port>, reseeds <dbFile>, starts a production server on it in fixture mode, then builds the video.
set -e
NAME=$1; PORT=$2; DB=$3
PID=$(powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort $PORT -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess" | tr -d '\r')
[ -n "$PID" ] && taskkill //PID "$PID" //T //F >/dev/null 2>&1 || true
sleep 2
node tools/video/seed-video-db.mjs "$DB" >/dev/null 2>&1
TOKEN=$(node -e "const {createClient}=require('@libsql/client');const d=createClient({url:'file:$DB'});d.execute(\"select patient_access_token t from discharge_cases where id='CF-DEMO-001'\").then(r=>{console.log(r.rows[0].t);d.close()})")
(DATABASE_URL=file:$DB LLM_MODE=fixture nohup npx next start -p "$PORT" > "${TEMP:-/tmp}/next$PORT.log" 2>&1 &)
for i in $(seq 1 30); do curl -s -o /dev/null http://localhost:$PORT/ && break; sleep 1; done
BASE=http://localhost:$PORT PATIENT_TOKEN="$TOKEN" node tools/video/$NAME.mjs
