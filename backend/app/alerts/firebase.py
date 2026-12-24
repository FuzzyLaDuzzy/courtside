"""Firebase Cloud Messaging over HTTP.

Google's ``firebase-admin`` package needs ``httpx==0.28.1`` and brings a database and a storage
client along, for the two requests made here.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any
from urllib.parse import quote

import httpx
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request
from google.oauth2 import service_account

from app.alerts.rules import Alert
from app.models import GameSummary

SCOPE = "https://www.googleapis.com/auth/firebase.messaging"

# httpx logs every address it asks, and a topic's address has the device in it: don't write down who
# asked for alerts.
logging.getLogger("httpx").addFilter(lambda record: "/registrations/" not in record.getMessage())


class AlertsUnavailable(Exception):
    """Alerts are not set up on this server."""


class AlertsError(Exception):
    """Firebase failed or refused the request."""


class Firebase:
    def __init__(self, http: httpx.AsyncClient, key: dict[str, Any], credentials: Any = None) -> None:
        self._http = http
        self._url = f"https://fcm.googleapis.com/v1/projects/{key['project_id']}"
        self._credentials = credentials or service_account.Credentials.from_service_account_info(
            key, scopes=[SCOPE]
        )

    async def send(self, game: GameSummary, alert: Alert) -> None:
        """One message for everyone with a bell on either team or on the game."""
        topics = (f"team-{game.away.team.id}", f"team-{game.home.team.id}", f"game-{game.id}")
        tag = f"game-{game.id}"  # each alert replaces the game's last one
        message = {
            "condition": " || ".join(f"'{topic}' in topics" for topic in topics),
            "notification": {"title": alert.title, "body": alert.text},
            "data": {"game": game.id},
            "android": {
                "ttl": f"{alert.ttl}s",
                "priority": "high",
                "notification": {"tag": tag, "channel_id": "games"},
            },
            "webpush": {
                "headers": {"TTL": str(alert.ttl), "Urgency": "high"},
                "notification": {"tag": tag},
            },
        }
        await self._ask("POST", "/messages:send", json={"message": message})

    async def set_topic(self, device: str, topic: str, on: bool) -> None:
        path = f"/registrations/{quote(device, safe='')}/topicSubscriptions"
        if on:
            await self._ask("POST", path, params={"topicName": topic}, json={}, fine=409)  # already in
        else:
            await self._ask("DELETE", f"{path}/{quote(topic, safe='')}", params={"allowMissing": "true"})

    async def _ask(self, method: str, path: str, fine: int | None = None, **request: Any) -> None:
        try:
            if not self._credentials.valid:
                await asyncio.to_thread(self._credentials.refresh, Request())
            response = await self._http.request(
                method,
                self._url + path,
                headers={"Authorization": f"Bearer {self._credentials.token}"},
                **request,
            )
        except GoogleAuthError as exc:
            raise AlertsError(f"Firebase sign-in failed ({type(exc).__name__})") from None
        except httpx.HTTPError as exc:
            raise AlertsError(f"Firebase could not be reached ({type(exc).__name__})") from exc
        if response.is_error and response.status_code != fine:
            try:
                reason = response.json()["error"]["status"]
            except (ValueError, KeyError, TypeError):
                reason = ""
            raise AlertsError(f"Firebase answered {response.status_code} {reason}".rstrip())
