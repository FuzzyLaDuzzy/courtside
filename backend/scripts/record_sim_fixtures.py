"""Record the ESPN responses the simulations need as small test fixtures.

    cd backend && python scripts/record_sim_fixtures.py

Writes (trimmed to the fields Courtside reads, so they stay small):

- tests/fixtures/scoreboard_season.json  every regular-season game of the season
- tests/fixtures/team_stats.json         per-game stats for all 30 teams, own and opponent
- tests/fixtures/player_stats.json       per-game stats for the players of the fixture teams
- win probability and play-by-play (with every shot's spot) added to summary_final.json and summary_live.json
- tests/fixtures/athlete_stats*.json      the fixture player's season-by-season averages
- tests/fixtures/player_stats_2026.json  last season's per-game stats for the fixture teams
- tests/fixtures/team_record_2026.json   the fixture team's record last season
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

import httpx

SITE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
WEB = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba"
CORE = "https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba"
FIXTURES = Path(__file__).resolve().parents[1] / "tests" / "fixtures"
PLAYER_TEAMS = {"18", "14"}  # New York and Miami: the teams of the fixture games
HISTORY_PLAYER = "3934672"  # Jalen Brunson: the fixture athlete
HISTORY_SEASON = 2026  # "last season" in the fixtures


def load(name: str) -> Any:
    return json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))


def save(name: str, data: Any, *, compact: bool = True) -> None:
    """New bulk fixtures are compact; the hand-readable ones keep their one-space indent."""
    path = FIXTURES / f"{name}.json"
    if compact:
        text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    else:
        text = json.dumps(data, indent=1)
    path.write_bytes(text.encode("utf-8"))  # LF line endings on every OS (write_text gives CRLF on Windows)
    print(f"{path.name}: {path.stat().st_size // 1024} KB")


def _trim_event(event: dict[str, Any]) -> dict[str, Any]:
    competition = event["competitions"][0]
    return {
        "id": event["id"],
        "date": event["date"],
        "season": event["season"],
        "status": {"type": {k: event["status"]["type"].get(k) for k in ("name", "state")}},
        "competitions": [
            {
                "notes": competition.get("notes", []),
                "competitors": [
                    {
                        "homeAway": c["homeAway"],
                        "score": c.get("score"),
                        "winner": c.get("winner"),
                        "team": {k: c["team"].get(k) for k in ("id", "abbreviation")},
                    }
                    for c in competition["competitors"]
                ],
            }
        ],
    }


def _months_events(http: httpx.Client, months: list[str], keep) -> list[dict[str, Any]]:
    events: dict[str, Any] = {}
    for month in months:
        for event in http.get(f"{SITE}/scoreboard", params={"dates": month, "limit": 1000}).json()["events"]:
            if keep(event):
                events[event["id"]] = _trim_event(event)
    return sorted(events.values(), key=lambda e: e["date"])


def season(http: httpx.Client) -> None:
    calendar = http.get(f"{SITE}/scoreboard").json()["leagues"][0]["calendar"]
    months = sorted({day[:7].replace("-", "") for day in calendar})
    events = _months_events(http, months, lambda e: e["season"]["type"] == 2)
    save("scoreboard_season", {"events": events})


def last_season(http: httpx.Client) -> None:
    """Every regular-season, play-in and playoff game of last season (the model replay)."""
    year = HISTORY_SEASON
    months = [f"{year - 1}{m:02d}" for m in (10, 11, 12)] + [f"{year}{m:02d}" for m in range(1, 7)]
    keep = lambda e: e["season"]["year"] == year and e["season"]["type"] in (2, 3, 5)  # noqa: E731
    save(f"scoreboard_season_{year}", {"events": _months_events(http, months, keep)})
    url = "https://site.web.api.espn.com/apis/v2/sports/basketball/nba/standings"
    raw = http.get(url, params={"season": year - 1}).json()
    save(
        f"standings_{year - 1}",
        {
            "name": raw.get("name"),
            "children": [
                {
                    **{k: c.get(k) for k in ("id", "name", "abbreviation")},
                    "standings": {"entries": [_trim_standing_entry(e) for e in c["standings"]["entries"]]},
                }
                for c in raw.get("children", [])
            ],
        },
    )


def team_stats(http: httpx.Client) -> None:
    raw = http.get(f"{WEB}/statistics/byteam", params={"limit": 50}).json()
    teams = [
        {
            "team": {k: t["team"].get(k) for k in ("id", "abbreviation", "displayName", "name", "location")},
            "categories": [{k: c.get(k) for k in ("name", "displayName", "values")} for c in t["categories"]],
        }
        for t in raw["teams"]
    ]
    glossary = [{k: c.get(k) for k in ("name", "displayName", "names")} for c in raw["categories"]]
    save("team_stats", {"teams": teams, "categories": glossary})


def player_stats(http: httpx.Client, season: int | None = None) -> None:
    params: dict[str, Any] = {"limit": 1000, "seasontype": 2}
    if season:
        params["season"] = season
    raw = http.get(f"{WEB}/statistics/byathlete", params=params).json()
    athletes = []
    for entry in raw["athletes"]:
        athlete = entry["athlete"]
        if str(athlete.get("teamId")) not in PLAYER_TEAMS:
            continue
        athletes.append(
            {
                "athlete": {
                    "id": athlete["id"],
                    "displayName": athlete.get("displayName"),
                    "shortName": athlete.get("shortName"),
                    "headshot": {"href": (athlete.get("headshot") or {}).get("href")},
                    "position": {"abbreviation": (athlete.get("position") or {}).get("abbreviation")},
                    "teamId": athlete.get("teamId"),
                },
                "categories": [{k: c.get(k) for k in ("name", "values")} for c in entry["categories"]],
            }
        )
    glossary = [{k: c.get(k) for k in ("name", "names")} for c in raw["categories"]]
    save(
        f"player_stats_{season}" if season else "player_stats", {"athletes": athletes, "categories": glossary}
    )


def _clock_seconds(text: str) -> float:
    if ":" in text:
        minutes, seconds = text.split(":")
        return int(minutes) * 60 + float(seconds)
    return float(text or 0)


def _trim_play(play: dict[str, Any]) -> dict[str, Any]:
    kept = {
        "id": play["id"],
        "period": {"number": play["period"]["number"]},
        "clock": {"displayValue": play["clock"]["displayValue"]},
        "homeScore": play.get("homeScore"),
        "awayScore": play.get("awayScore"),
    }
    if play.get("shootingPlay"):
        participants = play.get("participants") or []
        kept |= {
            "text": play.get("text"),
            "shootingPlay": True,
            "scoringPlay": play.get("scoringPlay"),
            "scoreValue": play.get("scoreValue"),
            "pointsAttempted": play.get("pointsAttempted"),
            "coordinate": play.get("coordinate"),
            "team": {"id": (play.get("team") or {}).get("id")},
            "participants": [{"athlete": {"id": participants[0]["athlete"]["id"]}}] if participants else [],
        }
    return kept


def win_probability(http: httpx.Client) -> None:
    for name in ("summary_final", "summary_live"):
        fixture = load(name)
        live = http.get(f"{SITE}/summary", params={"event": fixture["header"]["id"]}).json()
        plays = [_trim_play(p) for p in live.get("plays", [])]
        if name == "summary_live":
            # The fixture is frozen in the 1st quarter: keep only what had happened by then.
            status = fixture["header"]["competitions"][0]["status"]
            cutoff = _clock_seconds(status["displayClock"])
            plays = [
                p
                for p in plays
                if p["period"]["number"] < status["period"]
                or (
                    p["period"]["number"] == status["period"]
                    and _clock_seconds(p["clock"]["displayValue"]) >= cutoff
                )
            ]
        kept = {p["id"] for p in plays}
        fixture["plays"] = plays
        fixture["winprobability"] = [
            {"playId": w["playId"], "homeWinPercentage": w["homeWinPercentage"]}
            for w in live.get("winprobability", [])
            if w["playId"] in kept
        ]
        save(name, fixture, compact=False)

    pre = load("summary_pre")
    competitors = pre["header"]["competitions"][0]["competitors"]
    home = next(c for c in competitors if c["homeAway"] == "home")["team"]["id"]
    away = next(c for c in competitors if c["homeAway"] == "away")["team"]["id"]
    # ESPN drops the pre-game predictor once a game is played, so this one is illustrative.
    pre["predictor"] = {
        "header": "Matchup Predictor",
        "homeTeam": {"id": home, "gameProjection": "54.6", "teamChanceLoss": "45.4"},
        "awayTeam": {"id": away, "gameProjection": "45.4", "teamChanceLoss": "54.6"},
    }
    save("summary_pre", pre, compact=False)


TEAM_KEYS = (
    "id",
    "abbreviation",
    "displayName",
    "shortDisplayName",
    "name",
    "location",
    "color",
    "alternateColor",
)


def history(http: httpx.Client) -> None:
    for seasontype, name in ((2, "athlete_stats"), (3, "athlete_stats_playoffs")):
        raw = http.get(f"{WEB}/athletes/{HISTORY_PLAYER}/stats", params={"seasontype": seasontype}).json()
        save(
            name,
            {
                "teams": {
                    slug: {k: t.get(k) for k in TEAM_KEYS} for slug, t in (raw.get("teams") or {}).items()
                },
                "categories": [
                    {
                        "name": c.get("name"),
                        "names": c.get("names"),
                        "totals": c.get("totals"),
                        "statistics": [
                            {k: row.get(k) for k in ("season", "teamId", "teamSlug", "stats")}
                            for row in c.get("statistics") or []
                        ],
                    }
                    for c in raw.get("categories") or []
                    if c.get("name") == "averages"
                ],
            },
        )
    player_stats(http, HISTORY_SEASON)
    record = http.get(f"{CORE}/seasons/{HISTORY_SEASON}/types/2/teams/18/record").json()
    items = [{k: i.get(k) for k in ("name", "type", "summary")} for i in record.get("items") or []]
    save(f"team_record_{HISTORY_SEASON}", {"items": items})


STANDINGS_STATS = {
    "playoffSeed",
    "wins",
    "losses",
    "streak",
    "Home",
    "Road",
    "Last Ten Games",
    "avgPointsFor",
    "avgPointsAgainst",
    "differential",
    "clincher",
}


def _trim_standing_entry(entry: dict[str, Any]) -> dict[str, Any]:
    return {
        "team": {k: entry["team"].get(k) for k in TEAM_KEYS},
        "stats": [
            {k: s.get(k) for k in ("name", "type", "displayValue", "value", "summary")}
            for s in entry.get("stats", [])
            if s.get("name") in STANDINGS_STATS or s.get("type") in STANDINGS_STATS
        ],
    }


def priors(http: httpx.Client) -> None:
    """Last season's standings (team priors) and the division lists (tiebreakers)."""
    url = "https://site.web.api.espn.com/apis/v2/sports/basketball/nba/standings"
    raw = http.get(url, params={"season": HISTORY_SEASON}).json()
    save(
        f"standings_{HISTORY_SEASON}",
        {
            "name": raw.get("name"),
            "seasons": raw.get("seasons", [])[-1:],
            "children": [
                {
                    **{k: c.get(k) for k in ("id", "name", "abbreviation")},
                    "standings": {"entries": [_trim_standing_entry(e) for e in c["standings"]["entries"]]},
                }
                for c in raw.get("children", [])
            ],
        },
    )
    raw = http.get(url, params={"level": 3}).json()
    save(
        "standings_divisions",
        {
            "children": [
                {
                    **{k: c.get(k) for k in ("id", "name", "abbreviation")},
                    "children": [
                        {
                            **{k: d.get(k) for k in ("id", "name", "abbreviation")},
                            "standings": {
                                "entries": [
                                    {"team": {k: e["team"].get(k) for k in ("id", "abbreviation")}}
                                    for e in d.get("standings", {}).get("entries", [])
                                ]
                            },
                        }
                        for d in c.get("children", [])
                    ],
                }
                for c in raw.get("children", [])
            ]
        },
    )


def main() -> None:
    steps = {
        "season": season,
        "teams": team_stats,
        "players": player_stats,
        "winprob": win_probability,
        "history": history,
        "priors": priors,
        "backtest": last_season,
    }
    chosen = sys.argv[1:] or list(steps)
    with httpx.Client(timeout=60, headers={"User-Agent": "Courtside fixture recorder"}) as http:
        for step in chosen:
            if not re.fullmatch(r"\w+", step) or step not in steps:
                raise SystemExit(f"Unknown step {step!r}; choose from {', '.join(steps)}")
            steps[step](http)


if __name__ == "__main__":
    main()
