"""Build the public audience note from the included Wikimedia daily counts."""
import json
from pathlib import Path
from urllib.parse import quote

HERE = Path(__file__).resolve().parents[1] / "reports"
data = json.loads((HERE / "character-interest.json").read_text(encoding="utf-8"))
assert data["start"] == "20261128" and data["end"] == "20261227"
assert data["agent"] == "user" and data["access"] == "all-access"
articles = data["articles"]
assert len(articles) == len({(r["lang"], r["title"]) for r in articles}) == 51


def views(row, days):
    values = row["daily"][-days:]
    return sum(values) if None not in values else None


out = [
    "# Character interest by Wikipedia edition",
    "",
    "From 28 November to 27 December 2026 UTC. The last week covers 21–27 December.",
    "Each number links to the daily source. A dash indicates a missing edition or an incomplete window.",
    "An article view can be a repeat visit. Language editions do not identify the country of a reader.",
    "",
    "[Study and interpretation](../docs/roadmap.md) · [Daily counts](character-interest.json) · [Rebuild this table](../tools/interest.py)",
    ""
]
for group in ("games", "classics"):
    rows = [r for r in articles if r["group"] == group]
    names = list(dict.fromkeys(r["name"] for r in rows))
    out += ["## " + ("Game characters" if group == "games" else "Historical, literary and mythological figures"),
            "", "| Subject | EN 30d | JA 30d | ZH 30d | EN 7d | JA 7d | ZH 7d |",
            "| --- | ---: | ---: | ---: | ---: | ---: | ---: |"]
    for name in names:
        editions = {r["lang"]: r for r in rows if r["name"] == name}
        cells = [name]
        for days in (30, 7):
            for lang in ("en", "ja", "zh"):
                row = editions.get(lang)
                if not row:
                    cells.append("—")
                    continue
                assert len(row["daily"]) == 30
                assert all(v is None or (type(v) is int and v >= 0) for v in row["daily"])
                slug = quote(row["title"].replace(" ", "_"), safe="")
                url = ("https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/"
                       f"{lang}.wikipedia.org/all-access/user/{slug}/daily/20261128/20261227")
                assert row["url"] == url
                count = views(row, days)
                cells.append(f"[{count:,}]({url})" if count is not None else "—")
        out.append("| " + " | ".join(cells) + " |")
    for days in (30, 7):
        for lang in ("en", "ja", "zh"):
            ranks = sorted((views(r, days), r["name"]) for r in rows
                           if r["lang"] == lang and views(r, days) is not None)
            print(group, lang, days, "days,", len(ranks), "complete,", ranks[-1])
    out += [""]
out += [
    "Source · [Wikimedia Analytics API](https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/examples/page-metrics.html), per article, all access methods, user agent category, daily granularity. We use one main title per language without summing redirects. The sample was selected for design research. It is neither a worldwide poll nor Goddess Collection usage data.",
    ""
]
(HERE / "character-interest.md").write_text("\n".join(out), encoding="utf-8", newline="\n")
