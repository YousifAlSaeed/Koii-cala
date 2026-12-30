#!/usr/bin/env bash
# Used by build.yml before the app opens for the first time: a few good things, one of them from last year,
# so the app has a year to save as a PDF. And a year of hobbies, for the lanterns, some books, two goals, two pictures and two plans.
set -euo pipefail
if [ "$(uname)" = Darwin ]; then dir=~/Library/'Application Support'/com.yousifalsaeed.koicalendar; else dir=~/.local/share/com.yousifalsaeed.koicalendar; fi
last=$(($(date +%Y) - 1))
trip=$(python3 -c 'import datetime; print(datetime.date.today() + datetime.timedelta(12))')
today=$(date +%F)
hobbies=$(python3 - <<'PY'
import datetime, json
ids = ["guitar", "reading", "walk"]
today = datetime.date.today()
log = {str(today - datetime.timedelta(n)): ids[: n * n % 11 % 4] for n in range(300)}
log = {day: done for day, done in log.items() if done}
log[str(today)] = ids
shelf = [("Quiet", "Susan Cain", 333), ("The Unlikely Pilgrimage of Harold Fry and Other Very Long Walks", "Rachel Joyce", 368), ("رجال في الشمس", "غسان كنفاني", 112), ("Circe", "Madeline Miller", 393), ("Deep Work", "Cal Newport", 296)]
books = [{"id": f"b{n}", "title": t, "author": a, "pages": p, "page": p, "color": n + 1, "shelf": "finished", "finishedOn": str(today - datetime.timedelta(n))} for n, (t, a, p) in enumerate(shelf)]
books.append({"id": "now", "title": "Four Thousand Weeks", "author": "Oliver Burkeman", "pages": 288, "page": 74, "color": 0, "shelf": "reading"})
hobbies = [{"id": i, "name": i.title(), "createdOn": str(today - datetime.timedelta(300)), "archived": False} for i in ids]
print(json.dumps({"hobbies": hobbies, "hobbyLog": log, "hobbyDue": {day: 3 for day in log}, "books": books})[1:-1])
PY
)
mkdir -p "$dir/pictures"
for id in pond koi; do cp "$(dirname "$0")/../docs/pond.jpg" "$dir/pictures/$id.jpg"; done
cat > "$dir/state.json" <<JSON
{"version":1,"settings":{},$hobbies,"startedOn":"$last-11-10",
"goals":[{"id":"run","text":"Run a half marathon","place":0,"createdOn":"$today","doneOn":"$today"},
{"id":"learn","text":"Learn enough Japanese to order dinner and talk with my neighbour in Kyoto","place":1,"createdOn":"$today"}],
"pictures":[{"id":"pond","caption":"A pond of my own","ratio":1.3953},{"id":"koi","caption":"بركة هادئة","ratio":1.3953}],
"events":[{"id":"picnic","title":"Picnic by the sea","date":"$today","time":null,"notes":"","remindBefore":null},
{"id":"trip","title":"Trip to Kyoto","date":"$trip","time":"09:30","notes":"","remindBefore":null}],
"goodYears":[],"goodThings":[
{"id":"a","text":"First snow. ضحكنا كثيرا","on":"$last-12-31","color":1},
{"id":"b","text":"The bus waited for me. The driver smiled. I got home before the rain.","on":"$today","color":2},
{"id":"c","text":"A long call with an old friend. We laughed. Then we made soup together.","on":"$today","color":0}]}
JSON
