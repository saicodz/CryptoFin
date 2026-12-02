import math
import threading
import time
from datetime import datetime, timezone

import requests


API_URL = "https://api.coingecko.com/api/v3/coins/markets"
CACHE_SECONDS = 60

_cache = {
    "data": None,
    "expires_at": 0,
}

_cache_lock = threading.Lock()


class MarketDataError(Exception):
    pass


def _valid_number(value, allow_zero=True):
    try:
        number = float(value)
        return math.isfinite(number) and (
            number >= 0 if allow_zero else number > 0
        )
    except (TypeError, ValueError, OverflowError):
        return False


def _validate_coins(coins):
    if not isinstance(coins, list) or not coins:
        raise MarketDataError("CoinGecko returned no market records.")

    validated = []

    for coin in coins:
        if not isinstance(coin, dict):
            continue

        coin_id = coin.get("id")
        name = coin.get("name")
        symbol = coin.get("symbol")
        price = coin.get("current_price")

        if not all(isinstance(value, str) and value.strip()
                   for value in (coin_id, name, symbol)):
            continue

        if not _valid_number(price, allow_zero=False):
            continue

        validated.append(coin)

    if not validated:
        raise MarketDataError(
            "CoinGecko returned no valid cryptocurrency records."
        )

    return validated


def get_market_prices():
    """Fetch and cache the top 10 cryptocurrencies by market cap in INR."""

    now = time.monotonic()

    with _cache_lock:
        cached = _cache["data"]
        expires_at = _cache["expires_at"]

        if cached is not None and now < expires_at:
            return {
                **cached,
                "coins": list(cached["coins"]),
                "cached": True,
                "stale": False,
            }

    params = {
        "vs_currency": "inr",
        "order": "market_cap_desc",
        "per_page": 10,
        "page": 1,
        "sparkline": "false",
        "price_change_percentage": "24h",
    }

    try:
        response = requests.get(
            API_URL,
            params=params,
            headers={"accept": "application/json"},
            timeout=15,
        )
        response.raise_for_status()

        payload = response.json()
        coins = _validate_coins(payload)

        result = {
            "source": "CoinGecko",
            "currency": "INR",
            "count": len(coins),
            "fetched_at": datetime.now(timezone.utc).isoformat(),
            "coins": coins,
        }

        with _cache_lock:
            _cache["data"] = result
            _cache["expires_at"] = time.monotonic() + CACHE_SECONDS

        return {
            **result,
            "coins": list(coins),
            "cached": False,
            "stale": False,
        }

    except (requests.RequestException, ValueError, MarketDataError) as error:
        with _cache_lock:
            cached = _cache["data"]

        if cached is not None:
            return {
                **cached,
                "coins": list(cached["coins"]),
                "cached": True,
                "stale": True,
            }

        raise MarketDataError(
            "CoinGecko market data is currently unavailable."
        ) from error