from datetime import UTC, datetime, timedelta

from app.cache import TTLCache
from app.models import GameStatus, GameSummary, GameTeam, TeamRef
from app.service import StatsService

NOW = datetime(2026, 11, 28, 20, 0, tzinfo=UTC)


def _game(state: str, start: datetime) -> GameSummary:
    def side(home_away: str) -> GameTeam:
        team = TeamRef(id=home_away, abbreviation=home_away.upper(), name=home_away, display_name=home_away)
        return GameTeam(team=team, home_away=home_away)

    return GameSummary(
        id=state, date=start, status=GameStatus(state=state), home=side("home"), away=side("away")
    )


def _service(settings) -> StatsService:
    return StatsService(provider=None, cache=TTLCache(), settings=settings, now=lambda: NOW)  # type: ignore[arg-type]


def test_schedule_ttl_is_live_during_a_game(settings):
    games = [_game("post", NOW - timedelta(days=1)), _game("in", NOW), _game("pre", NOW + timedelta(days=2))]
    assert _service(settings).schedule_ttl(games) == 30


def test_schedule_ttl_tightens_before_tipoff(settings):
    assert _service(settings).schedule_ttl([_game("pre", NOW + timedelta(minutes=10))]) == 30
    assert _service(settings).schedule_ttl([_game("pre", NOW + timedelta(minutes=20))]) == 300


def test_schedule_ttl_defaults_between_games(settings):
    assert _service(settings).schedule_ttl([_game("pre", NOW + timedelta(days=1))]) == 600
    assert _service(settings).schedule_ttl([_game("post", NOW - timedelta(days=1))]) == 900
    assert _service(settings).schedule_ttl([]) == 900
