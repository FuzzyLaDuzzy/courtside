"""ESPN data provider. All ESPN-specific URLs and JSON shapes stay inside this package."""

from app.providers.espn.client import EspnClient, EspnUrls
from app.providers.espn.provider import EspnProvider

__all__ = ["EspnClient", "EspnProvider", "EspnUrls"]
