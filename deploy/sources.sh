#!/usr/bin/env bash
# DATA-03 — connect a live price source so charts are drawn from real prices (docs/03): a broker's own bars
# (OANDA, Capital.com, FOREX.com) or the Twelve Data market data API.
# Run as root:
#   deploy/sources.sh               choose a source, type its API details, check them at the source, save, restart the API
#   deploy/sources.sh --status      which sources are set on this server, and whether each one answers right now
#   deploy/sources.sh --remove ID   take a source off this server (ID: oanda | capitalcom | forexcom | twelvedata)
# Secrets are typed here (hidden) and kept in deploy/.env only: never in chat, email or Git. Nothing is saved unless the
# source accepts the details and returns bars; on a refusal deploy/.env is left exactly as it was.
# Tests pass SOURCE and the source's variables (OANDA_API_TOKEN, TWELVEDATA_API_KEY, …) with SOURCES_YES=1 to skip the questions.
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
  title() { case "$1" in oanda) echo OANDA ;; capitalcom) echo Capital.com ;; forexcom) echo FOREX.com ;; twelvedata) echo "Twelve Data" ;; esac; }
  key_of() {
    case "$1" in oanda) echo OANDA_API_TOKEN ;; capitalcom) echo CAPITALCOM_API_KEY ;; forexcom) echo FOREXCOM_APP_KEY ;; twelvedata) echo TWELVEDATA_API_KEY ;; esac
  }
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
  # MARKET_DATA_ROUTES with the asset classes $2… pointed at $1; the other classes keep their source
  routes_assign() {
    local id="$1" out="" kv c
    shift
    IFS=',' read -r -a parts <<<"$(envval MARKET_DATA_ROUTES)"
    for kv in "${parts[@]}"; do
      [ -n "$kv" ] || continue
      for c in "$@"; do [ "${kv%%=*}" = "$c" ] && continue 2; done
      out="${out:+$out,}$kv"
    done
    for c in "$@"; do out="${out:+$out,}$c=$id"; done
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
  check() { "$TW" run --rm --no-deps -T api node apps/api/dist/tools/feed-check.js "${2:-XAUUSD}" 15m 0 "$1" 2>&1; }
  # which plan the Twelve Data key has: lines of name=value (plan, per_minute, and on the free plan per_day, used_today)
  td_plan() { "$TW" run --rm --no-deps -T api node apps/api/dist/tools/twelvedata-plan.js 2>&1; }
  td_val() { { printf '%s\n' "$2" | grep "^$1=" || true; } | head -1 | cut -d= -f2 | tr -cd 'a-z0-9+_-'; }
  # what each kind of plan may be used for, in Twelve Data's own terms (twelvedata.com/pricing, read 2026-12-16)
  td_terms() {
    case "$1" in
      basic) echo "the free plan: for trying the connection. 800 requests a day, and its data may not be shown to visitors or used in production." ;;
      venture* | enterprise*) echo "a business plan: its data may be shown to the visitors of the site." ;;
      *) echo "an individual plan: for your own or internal use. Showing its data to the public needs a business plan (Venture)." ;;
    esac
  }

  # Twelve Data: the key says which plan it has, so the budgets are set from the plan and not typed by hand; then every
  # asset class is tried, and only the ones the plan really serves are pointed at it.
  twelvedata_setup() {
    say "Twelve Data API key"
    echo "The key is on your Twelve Data account page: twelvedata.com → sign in → API Keys. A free account has one."
    cp -p "$ENV" "$ENV.before-sources"
    undo() { cat "$ENV.before-sources" >"$ENV" && rm -f "$ENV.before-sources" && echo "deploy/.env left as it was."; }
    ask TWELVEDATA_API_KEY "API key (hidden while you type or paste)" secret
    set_env TWELVEDATA_API_KEY "$TWELVEDATA_API_KEY"

    say "asking Twelve Data which plan this key has"
    if ! info="$(td_plan)"; then
      undo
      echo "$info" | grep '^FAIL' | head -3 || echo "$info" | tail -5
      case "$info" in
        *apikey* | *401*) echo "→ Twelve Data does not know this key: copy it again from the API Keys page" ;;
        *ENOTFOUND* | *ECONNREFUSED* | *"fetch failed"* | *timeout*) echo "→ Twelve Data was not reachable from this server: try again in a minute" ;;
      esac
      exit 1
    fi
    plan="$(td_val plan "$info")"
    per_minute="$(td_val per_minute "$info")"
    per_day="$(td_val per_day "$info")"
    [[ "$per_minute" =~ ^[0-9]+$ ]] || { undo; echo "Twelve Data's answer had no plan limit in it:"; echo "$info" | tail -5; exit 1; }
    # 80% of the plan's limit: room for the minute to roll over without a refusal
    credits=$((per_minute * 8 / 10))
    [ "$credits" -ge 1 ] || credits=1
    # live streaming comes with the plans that carry WebSocket credits; the others re-read the last bars
    case "$plan" in pro* | ultra* | venture* | enterprise*) ws=true ;; *) ws=false ;; esac
    # a daily cap (the free plan) is stretched over the day: one request a minute for an open chart
    poll=15
    [ -n "$per_day" ] && poll=60
    case "$plan" in venture* | enterprise*) licensed=true ;; *) licensed=false ;; esac
    echo "plan: $plan · $per_minute requests a minute${per_day:+ · $per_day a day ($(td_val used_today "$info") used today)}"
    td_terms "$plan"
    set_env TWELVEDATA_PLAN "$plan"
    set_env TWELVEDATA_CREDITS_PER_MINUTE "$credits"
    set_env TWELVEDATA_CREDITS_PER_DAY "${per_day:-0}"
    set_env TWELVEDATA_WS "$ws"
    set_env TWELVEDATA_POLL_SECONDS "$poll"
    set_env TWELVEDATA_LICENSED "$licensed"

    say "checking which markets this plan serves"
    served=()
    for pair in metal:XAUUSD forex:EURUSD crypto:BTCUSD index:US100 commodity:USOIL; do
      class="${pair%%:*}" sym="${pair##*:}"
      out="$(check twelvedata "$sym")" && rc=0 || rc=$?
      if [ "$rc" != 0 ] && [[ "$out" == *"current minute"* ]]; then
        echo "  (this minute's requests are used: waiting for the next one)"
        sleep 61
        out="$(check twelvedata "$sym")" && rc=0 || rc=$?
      fi
      if [ "$rc" = 0 ]; then
        served+=("$class")
        printf '  %-10s %-7s ✓  last bar %s\n' "$class" "$sym" "$(echo "$out" | grep -A3 '^candles' | tail -1 | sed -E 's/^ +//')"
      else
        printf '  %-10s %-7s ✗  %s\n' "$class" "$sym" "$(echo "$out" | grep '^FAIL' | head -1 | sed -E 's/^FAIL +: //' | cut -c1-150)"
      fi
    done
    if [ "${#served[@]}" = 0 ]; then
      undo
      echo "the key is right but no market answered: nothing was changed"
      exit 1
    fi
    rm -f "$ENV.before-sources"
    [[ " ${served[*]} " == *" metal "* ]] || echo "NOTE: gold (XAU/USD) is not served on this plan: gold charts keep their current source."

    yn="${SOURCES_DEFAULT:-}"
    if [ -z "$yn" ] && [ "${SOURCES_YES:-}" != 1 ]; then
      echo
      echo "sources now (MARKET_DATA_ROUTES): $(envval MARKET_DATA_ROUTES)"
      read -r -p "Draw these from Twelve Data: ${served[*]}? [Y/n] " yn
    fi
    if [[ "${yn:-y}" =~ ^[Yy] ]]; then
      set_env MARKET_DATA_ROUTES "$(routes_assign twelvedata "${served[@]}")"
      set_env MARKET_DATA_PROVIDER demo
      echo "drawn from Twelve Data: ${served[*]}"
    else
      echo "the key is saved; the charts keep their sources"
    fi

    restart_api
    say "done"
    cat <<EOF
  Twelve Data is connected on the $plan plan: $([ "$ws" = true ] && echo "live streaming" || echo "an open chart is updated every $poll seconds").
  $(td_terms "$plan")
  after a plan change  : run deploy/sources.sh again with the same key: it reads the new plan and sets the limits
  check again any time : deploy/sources.sh --status
EOF
  }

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
      if [ -z "$(envval TWELVEDATA_API_KEY)" ]; then
        printf '  %-12s not set\n' "Twelve Data"
      elif out="$(td_plan)"; then
        today=""
        [ -n "$(td_val per_day "$out")" ] && today=", $(td_val used_today "$out") of $(td_val per_day "$out") used today"
        printf '  %-12s answers ✓  plan %s, %s requests a minute%s\n' "Twelve Data" "$(td_val plan "$out")" "$(td_val per_minute "$out")" "$today"
      else
        printf '  %-12s FAILS     %s\n' "Twelve Data" "$(echo "$out" | grep '^FAIL' | head -1)"
      fi
      exit 0
      ;;
    --remove)
      id="${2:-}"
      [ -n "$(title "$id")" ] || { echo "usage: deploy/sources.sh --remove oanda|capitalcom|forexcom|twelvedata"; exit 2; }
      [ -w "$ENV" ] || { echo "deploy/.env is not writable: run as root"; exit 2; }
      case "$id" in
        oanda) vars="OANDA_API_TOKEN OANDA_ACCOUNT_ID" ;;
        capitalcom) vars="CAPITALCOM_API_KEY CAPITALCOM_IDENTIFIER CAPITALCOM_PASSWORD" ;;
        forexcom) vars="FOREXCOM_USERNAME FOREXCOM_PASSWORD FOREXCOM_APP_KEY" ;;
        twelvedata)
          vars="TWELVEDATA_API_KEY TWELVEDATA_PLAN"
          set_env TWELVEDATA_CREDITS_PER_DAY 0
          set_env TWELVEDATA_WS false
          set_env TWELVEDATA_LICENSED false
          ;;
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
  # whatever stops the script before the source has answered (a missing value, Ctrl-C, an error) puts deploy/.env back
  trap 'if [ -f "$ENV.before-sources" ]; then cat "$ENV.before-sources" >"$ENV"; rm -f "$ENV.before-sources"; echo "deploy/.env left as it was."; fi' EXIT

  say "which source?"
  SOURCE="${SOURCE:-}"
  if [ -z "$SOURCE" ]; then
    for id in oanda capitalcom forexcom twelvedata; do
      [ -n "$(envval "$(key_of "$id")")" ] && state="set: entering it again replaces it" || state="not set"
      case "$id" in oanda) n=1 ;; capitalcom) n=2 ;; forexcom) n=3 ;; twelvedata) n=4 ;; esac
      printf '  %s. %-12s %s\n' "$n" "$(title "$id")" "$state"
    done
    echo "  (1 to 3 are brokers: their own bars. 4 is a market data service. FXCM is not in the list: it retired its REST API)"
    read -r -p "Number [1]: " n
    case "${n:-1}" in 1) SOURCE=oanda ;; 2) SOURCE=capitalcom ;; 3) SOURCE=forexcom ;; 4) SOURCE=twelvedata ;; *) echo "no such choice"; exit 2 ;; esac
  fi
  NAME="$(title "$SOURCE")"
  [ -n "$NAME" ] || { echo "unknown source '$SOURCE'"; exit 2; }
  if [ "$SOURCE" = twelvedata ]; then
    twelvedata_setup
    exit 0
  fi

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
