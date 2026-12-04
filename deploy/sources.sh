#!/usr/bin/env bash
# DATA-03 — connect a broker's price feed (OANDA, Capital.com, FOREX.com) so charts are drawn from its own bars (docs/03).
# Run as root:
#   deploy/sources.sh               choose a broker, type its API details, check them against the broker, save, restart the API
#   deploy/sources.sh --status      which brokers are set on this server, and whether each one answers right now
#   deploy/sources.sh --remove ID   take a broker off this server (ID: oanda | capitalcom | forexcom)
# Secrets are typed here (hidden) and kept in deploy/.env only: never in chat, email or Git. Nothing is saved unless the
# broker accepts the details and returns gold bars; on a refusal deploy/.env is left exactly as it was.
# Tests pass SOURCE and the broker's variables (OANDA_API_TOKEN, …) with SOURCES_YES=1 to skip the questions.
set -euo pipefail

main() {
  DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  ENV="$DIR/.env"
  TW="$DIR/tw"
  [ -f "$ENV" ] || { echo "deploy/.env not found: run deploy/setup.sh first"; exit 2; }
  say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
  envval() { # the value as stored, without the quotes put around values that have special characters
    local v
    v="$(grep "^$1=" "$ENV" | tail -1 | cut -d= -f2-)" || true
    case "$v" in \'*\') v="${v:1:${#v}-2}" ;; esac
    printf %s "$v"
  }
  # the value goes through the environment, not awk -v: awk would rewrite backslashes in a password
  set_env() {
    local v="$2"
    [[ "$v" =~ ^[A-Za-z0-9._@:/+=,-]*$ ]] || v="'$v'"
    K="$1" V="$v" awk 'BEGIN { k = ENVIRON["K"]; v = ENVIRON["V"]; done = 0 }
      index($0, k "=") == 1 { print k "=" v; done = 1; next } { print } END { if (!done) print k "=" v }' "$ENV" >"$ENV.new"
    cat "$ENV.new" >"$ENV" && rm -f "$ENV.new"
  }
  ask() { # VAR "prompt" [secret] [default]
    local v="${!1:-}"
    if [ -z "$v" ]; then
      if [ "${3:-}" = secret ]; then read -r -s -p "$2: " v && echo; else read -r -p "$2: " v; fi
    fi
    # pasted values often carry a space or a line break at either end
    v="$(printf %s "$v" | tr -d '\r\n' | sed -E 's/^[[:space:]]+//; s/[[:space:]]+$//')"
    [ -n "$v" ] || v="${4:-}"
    [ -n "$v" ] || { echo "$1 is required"; exit 2; }
    case "$v" in *\'*) echo "a value with a single quote (') cannot be stored: change it at the broker first"; exit 2 ;; esac
    printf -v "$1" %s "$v"
  }
  title() { case "$1" in oanda) echo OANDA ;; capitalcom) echo Capital.com ;; forexcom) echo FOREX.com ;; esac; }
  key_of() { case "$1" in oanda) echo OANDA_API_TOKEN ;; capitalcom) echo CAPITALCOM_API_KEY ;; forexcom) echo FOREXCOM_APP_KEY ;; esac; }
  # MARKET_DATA_ROUTES with gold, silver and forex pointed at $1 (empty: taken off it); other classes keep their source
  routes_with() {
    local out="" kv
    IFS=',' read -r -a parts <<<"$(envval MARKET_DATA_ROUTES)"
    for kv in "${parts[@]}"; do
      [ -n "$kv" ] || continue
      case "$kv" in metal=* | forex=*) [ -n "$1" ] && continue ;; esac
      [ -n "${2:-}" ] && [ "${kv#*=}" = "$2" ] && continue
      out="${out:+$out,}$kv"
    done
    [ -n "$1" ] && out="metal=$1,forex=$1${out:+,$out}"
    printf %s "$out"
  }
  restart_api() {
    say "restarting the API with the new settings (a few seconds)"
    "$TW" up -d --no-deps api
    for _ in $(seq 1 60); do
      "$TW" exec -T api wget -qO /dev/null http://127.0.0.1:4000/api/v1/health 2>/dev/null && { echo "API up ✓"; return 0; }
      sleep 3
    done
    echo "WARNING: the API is not answering yet: deploy/tw logs api"
  }
  # a one-off container with the settings in deploy/.env: the running API is not touched
  check() { "$TW" run --rm --no-deps -T api node apps/api/dist/tools/feed-check.js XAUUSD 15m 0 "$1" 2>&1; }

  case "${1:-}" in
    --status)
      echo "default sources (MARKET_DATA_ROUTES): $(envval MARKET_DATA_ROUTES || true)"
      for id in oanda capitalcom forexcom; do
        if [ -z "$(envval "$(key_of "$id")")" ]; then
          printf '  %-12s not set\n' "$(title "$id")"
        elif out="$(check "$id")"; then
          printf '  %-12s answers ✓  %s\n' "$(title "$id")" "$(echo "$out" | grep -A3 '^candles' | tail -1 | sed -E 's/^ +//')"
        else
          printf '  %-12s FAILS     %s\n' "$(title "$id")" "$(echo "$out" | grep '^FAIL' | head -1)"
        fi
      done
      echo "  FXCM         not available: FXCM retired its REST API; it needs a ForexConnect bridge (a later stage)"
      exit 0
      ;;
    --remove)
      id="${2:-}"
      [ -n "$(title "$id")" ] || { echo "usage: deploy/sources.sh --remove oanda|capitalcom|forexcom"; exit 2; }
      [ -w "$ENV" ] || { echo "deploy/.env is not writable: run as root"; exit 2; }
      case "$id" in
        oanda) vars="OANDA_API_TOKEN OANDA_ACCOUNT_ID" ;;
        capitalcom) vars="CAPITALCOM_API_KEY CAPITALCOM_IDENTIFIER CAPITALCOM_PASSWORD" ;;
        forexcom) vars="FOREXCOM_USERNAME FOREXCOM_PASSWORD FOREXCOM_APP_KEY" ;;
      esac
      for v in $vars; do set_env "$v" ""; done
      set_env MARKET_DATA_ROUTES "$(routes_with "" "$id")"
      restart_api
      echo "$(title "$id") is off this server; charts that used it are back on the default source"
      exit 0
      ;;
    "") ;;
    *) echo "unknown option $1"; exit 2 ;;
  esac
  [ -w "$ENV" ] || { echo "deploy/.env is not writable: run as root"; exit 2; }

  say "which broker?"
  SOURCE="${SOURCE:-}"
  if [ -z "$SOURCE" ]; then
    for id in oanda capitalcom forexcom; do
      [ -n "$(envval "$(key_of "$id")")" ] && state="set: entering it again replaces it" || state="not set"
      case "$id" in oanda) n=1 ;; capitalcom) n=2 ;; forexcom) n=3 ;; esac
      printf '  %s. %-12s %s\n' "$n" "$(title "$id")" "$state"
    done
    echo "  (FXCM is not in the list: it retired its REST API and needs a separate bridge, a later stage)"
    read -r -p "Number [1]: " n
    case "${n:-1}" in 1) SOURCE=oanda ;; 2) SOURCE=capitalcom ;; 3) SOURCE=forexcom ;; *) echo "no such choice"; exit 2 ;; esac
  fi
  NAME="$(title "$SOURCE")"
  [ -n "$NAME" ] || { echo "unknown broker '$SOURCE'"; exit 2; }

  say "$NAME API details (docs/03 shows where to find each one)"
  cp -p "$ENV" "$ENV.before-sources"
  case "$SOURCE" in
    oanda)
      echo "The token comes from the OANDA account page: Manage API Access → Generate. A practice (demo) account is enough."
      ask OANDA_ENV "Account type: practice or live [practice]" "" practice
      [[ "$OANDA_ENV" =~ ^(practice|live)$ ]] || { echo "type practice or live"; exit 2; }
      ask OANDA_API_TOKEN "API token (hidden while you type or paste)" secret
      set_env OANDA_ENV "$OANDA_ENV"
      set_env OANDA_API_TOKEN "$OANDA_API_TOKEN"
      set_env OANDA_ACCOUNT_ID ""
      ;;
    capitalcom)
      echo "The key comes from Capital.com: Settings → API integrations → Generate new key (two-factor login must be on)."
      echo "The password asked here is the one you chose for that key, not the password of the account."
      ask CAPITALCOM_ENV "Account type: demo or live [demo]" "" demo
      [[ "$CAPITALCOM_ENV" =~ ^(demo|live)$ ]] || { echo "type demo or live"; exit 2; }
      ask CAPITALCOM_IDENTIFIER "Login email of the Capital.com account"
      ask CAPITALCOM_API_KEY "API key (hidden)" secret
      ask CAPITALCOM_PASSWORD "Password of the API key (hidden)" secret
      set_env CAPITALCOM_ENV "$CAPITALCOM_ENV"
      set_env CAPITALCOM_IDENTIFIER "$CAPITALCOM_IDENTIFIER"
      set_env CAPITALCOM_API_KEY "$CAPITALCOM_API_KEY"
      set_env CAPITALCOM_PASSWORD "$CAPITALCOM_PASSWORD"
      ;;
    forexcom)
      echo "FOREX.com gives API access on request: ask its support for an AppKey for the account, then enter it here."
      ask FOREXCOM_USERNAME "FOREX.com username"
      ask FOREXCOM_PASSWORD "Password (hidden)" secret
      ask FOREXCOM_APP_KEY "AppKey (hidden)" secret
      set_env FOREXCOM_USERNAME "$FOREXCOM_USERNAME"
      set_env FOREXCOM_PASSWORD "$FOREXCOM_PASSWORD"
      set_env FOREXCOM_APP_KEY "$FOREXCOM_APP_KEY"
      ;;
  esac

  say "asking $NAME for gold bars with these details"
  if ! out="$(check "$SOURCE")"; then
    cat "$ENV.before-sources" >"$ENV" && rm -f "$ENV.before-sources"
    echo "$out" | grep -E '^(FAIL|warning)' | head -5 || echo "$out" | tail -5
    case "$out" in
      *401* | *403* | *uthoriz* | *"invalid.details"* | *nvalid*) echo "→ $NAME refused the details: check each one, and that the account type (practice/demo or live) is the one the key was made for" ;;
      *ENOTFOUND* | *ECONNREFUSED* | *"fetch failed"* | *timeout*) echo "→ $NAME was not reachable from this server: try again in a minute" ;;
    esac
    echo "deploy/.env left as it was."
    exit 1
  fi
  rm -f "$ENV.before-sources"
  echo "$out" | grep -A3 '^candles'
  echo "$NAME answered ✓"

  current="$(envval MARKET_DATA_ROUTES)"
  if [[ ",$current," == *",metal=$SOURCE,"* ]]; then
    echo "$NAME is already the default source for gold, silver and forex"
  else
    yn="${SOURCES_DEFAULT:-}"
    if [ -z "$yn" ] && [ "${SOURCES_YES:-}" != 1 ]; then
      echo
      echo "Every chart opens on the default source; the others stay one click away in the strip above the chart."
      read -r -p "Make $NAME the default for gold, silver and forex? [Y/n] " yn
    fi
    if [[ "${yn:-y}" =~ ^[Yy] ]]; then
      set_env MARKET_DATA_ROUTES "$(routes_with "$SOURCE")"
      set_env MARKET_DATA_PROVIDER demo
      echo "default source for gold, silver and forex: $NAME"
    fi
  fi

  restart_api
  say "done"
  cat <<EOF
  $NAME is connected. Open the chart: the strip under the timeframes lists the sources and the price gap between them.
  check again any time : deploy/sources.sh --status
  add another broker   : deploy/sources.sh
  note                 : a personal or practice account's data is for your own use; showing it to the public needs the
                         broker's agreement (docs/03). When you have it, set ${SOURCE^^}_LICENSED=true in deploy/.env.
EOF
}

main "$@"
