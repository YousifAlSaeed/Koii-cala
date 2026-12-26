#!/usr/bin/env bash
# Used by build.yml before the app opens for the first time: a few good things, one of them from last year,
# so the app has a year to save as a PDF. And a year of hobbies, for the squares.
set -euo pipefail
if [ "$(uname)" = Darwin ]; then dir=~/Library/'Application Support'/com.yousifalsaeed.koicalendar; else dir=~/.local/share/com.yousifalsaeed.koicalendar; fi
last=$(($(date +%Y) - 1))
today=$(date +%F)
hobbies=$(python3 - <<'PY'
import datetime, json
ids = ["guitar", "reading", "walk"]
today = datetime.date.today()
log = {str(today - datetime.timedelta(n)): ids[: n * n % 11 % 4] for n in range(300)}
log = {day: done for day, done in log.items() if done}
log[str(today)] = ids
hobbies = [{"id": i, "name": i.title(), "createdOn": str(today - datetime.timedelta(300)), "archived": False} for i in ids]
print(json.dumps({"hobbies": hobbies, "hobbyLog": log, "hobbyDue": {day: 3 for day in log}})[1:-1])
PY
)
mkdir -p "$dir"
cat > "$dir/state.json" <<JSON
{"version":1,"settings":{},$hobbies,"startedOn":"$last-11-10","goodYears":[],"goodThings":[
{"id":"a","text":"First snow. ضحكنا كثيرا","on":"$last-12-31","color":1},
{"id":"b","text":"The bus waited for me. The driver smiled. I got home before the rain.","on":"$today","color":2},
{"id":"c","text":"A long call with an old friend. We laughed. Then we made soup together.","on":"$today","color":0}]}
JSON
