
import math
import re
import threading
import time
from concurrent.futures import Future
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

import requests
from sqlalchemy import text

from database import engine


API_URL = "https://api.coingecko.com/api/v3/coins/{coin_id}/market_chart"

# Cache durations.
CACHE_SECONDS = 600
LOCAL_CACHE_SECONDS = 60
EMPTY_CACHE_SECONDS = 20

# Global spacing between requests to CoinGecko.
API_REQUEST_INTERVAL = 10

# Default cooldown when CoinGecko returns HTTP 429 without Retry-After.
DEFAULT_RATE_LIMIT_COOLDOWN = 60

SUPPORTED_PERIODS = {1, 7, 30, 60, 90}
COIN_ID_PATTERN = re.compile(r"^[a-z0-9-]{1,100}$")

_history_cache = {}
_cache_lock = threading.Lock()

# Prevent duplicate simultaneous requests for the same coin and period.
_inflight_requests = {}
_inflight_lock = threading.Lock()

# Shared rate-limit protection across all coins.
_api_request_lock = threading.Lock()
_next_api_request_at = 0.0
_rate_limit_until = 0.0


class MarketHistoryError(Exception):
    """Raised when historical market data cannot be retrieved safely."""


def _validate_coin_id(coin_id):
    coin_id = str(coin_id or "").strip().lower()

    if not COIN_ID_PATTERN.fullmatch(coin_id):
        raise MarketHistoryError("A valid cryptocurrency ID is required.")

    return coin_id


def _validate_days(days):
    try:
        days = int(days)
    except (TypeError, ValueError):
        raise MarketHistoryError("Invalid historical period.")

    if days not in SUPPORTED_PERIODS:
        raise MarketHistoryError(
            "Unsupported period. Choose 1, 7, 30, 60 or 90 days."
        )

    return days


def _copy_result(result):
    copied = dict(result)
    copied["history"] = [
        dict(point) for point in result.get("history", [])
    ]
    return copied


def _get_cached_history(coin_id, days):
    with _cache_lock:
        cached = _history_cache.get((coin_id, days))

        if cached and time.monotonic() < cached["expires_at"]:
            result = _copy_result(cached["result"])
            result["cached"] = True
            return result

    return None


def _get_stale_cached_history(coin_id, days):
    with _cache_lock:
        cached = _history_cache.get((coin_id, days))

        if cached:
            result = _copy_result(cached["result"])
            result["cached"] = True
            result["stale"] = True
            result["data_note"] = (
                "CoinGecko could not refresh the historical data. "
                "Showing previously cached observations."
            )
            return result

    return None


def _save_history_cache(coin_id, days, result, duration):
    with _cache_lock:
        _history_cache[(coin_id, days)] = {
            "result": _copy_result(result),
            "expires_at": time.monotonic() + duration,
        }


def _clean_history(history):
    """Validate, normalize, sort and deduplicate UTC observations."""

    cleaned = []

    for point in history:
        try:
            recorded_at = datetime.fromisoformat(
                str(point["recorded_at"]).replace("Z", "+00:00")
            )

            if recorded_at.tzinfo is None:
                recorded_at = recorded_at.replace(tzinfo=timezone.utc)
            else:
                recorded_at = recorded_at.astimezone(timezone.utc)

            price = float(point["price_inr"])

            if not math.isfinite(price) or price <= 0:
                continue

            cleaned.append({
                "recorded_at": recorded_at.isoformat(),
                "price_inr": price,
            })

        except (KeyError, TypeError, ValueError, OverflowError):
            continue

    deduplicated = {}

    for point in cleaned:
        deduplicated[point["recorded_at"]] = point

    return sorted(
        deduplicated.values(),
        key=lambda point: point["recorded_at"],
    )


def _get_retry_after_seconds(response):
    """Read Retry-After as seconds or an HTTP date."""

    retry_after = response.headers.get("Retry-After")

    if not retry_after:
        return DEFAULT_RATE_LIMIT_COOLDOWN

    try:
        return max(0.0, float(retry_after))
    except (TypeError, ValueError):
        pass

    try:
        retry_datetime = parsedate_to_datetime(retry_after)

        if retry_datetime.tzinfo is None:
            retry_datetime = retry_datetime.replace(tzinfo=timezone.utc)

        remaining = (
            retry_datetime - datetime.now(timezone.utc)
        ).total_seconds()

        return max(0.0, remaining)

    except (TypeError, ValueError, OverflowError):
        return DEFAULT_RATE_LIMIT_COOLDOWN


def _reserve_api_request_slot():
    """
    Reserve a globally spaced request slot.

    The lock is released before the HTTP request, so unrelated
    application operations are not blocked by network latency.
    """

    global _next_api_request_at

    with _api_request_lock:
        now = time.monotonic()

        if now < _rate_limit_until:
            remaining = max(
                1,
                math.ceil(_rate_limit_until - now),
            )

            raise MarketHistoryError(
                "CoinGecko rate limit is active. "
                f"Please try again in approximately {remaining} seconds."
            )

        wait_seconds = max(0.0, _next_api_request_at - now)

        if wait_seconds > 0:
            time.sleep(wait_seconds)

        # Recheck cooldown after waiting.
        now = time.monotonic()

        if now < _rate_limit_until:
            remaining = max(
                1,
                math.ceil(_rate_limit_until - now),
            )

            raise MarketHistoryError(
                "CoinGecko rate limit is active. "
                f"Please try again in approximately {remaining} seconds."
            )

        _next_api_request_at = (
            time.monotonic() + API_REQUEST_INTERVAL
        )


def _activate_rate_limit(response):
    global _rate_limit_until

    cooldown = _get_retry_after_seconds(response)

    with _api_request_lock:
        _rate_limit_until = max(
            _rate_limit_until,
            time.monotonic() + cooldown,
        )

    return cooldown


def _fetch_coingecko_history(coin_id, days):
    """Fetch and validate historical INR prices from CoinGecko."""

    _reserve_api_request_slot()

    try:
        response = requests.get(
            API_URL.format(coin_id=coin_id),
            params={
                "vs_currency": "inr",
                "days": days,
            },
            headers={"accept": "application/json"},
            timeout=20,
        )

        if response.status_code == 429:
            cooldown = _activate_rate_limit(response)

            raise MarketHistoryError(
                "CoinGecko temporarily rate-limited historical requests. "
                f"Please try again in approximately "
                f"{math.ceil(cooldown)} seconds."
            )

        response.raise_for_status()

    except requests.RequestException:
        raise

    try:
        payload = response.json()
    except ValueError as error:
        raise MarketHistoryError(
            "CoinGecko returned invalid JSON."
        ) from error

    if not isinstance(payload, dict):
        raise MarketHistoryError(
            "CoinGecko returned an invalid historical response."
        )

    raw_prices = payload.get("prices")

    if not isinstance(raw_prices, list):
        raise MarketHistoryError(
            "CoinGecko returned an invalid historical response."
        )

    history = []
    now_ms = datetime.now(timezone.utc).timestamp() * 1000

    for point in raw_prices:
        if not isinstance(point, list) or len(point) < 2:
            continue

        try:
            timestamp_ms = float(point[0])
            price = float(point[1])

            if (
                not math.isfinite(timestamp_ms)
                or not math.isfinite(price)
                or timestamp_ms <= 0
                or timestamp_ms > now_ms + 60_000
                or price <= 0
            ):
                continue

            recorded_at = datetime.fromtimestamp(
                timestamp_ms / 1000,
                tz=timezone.utc,
            )

            history.append({
                "price_inr": price,
                "recorded_at": recorded_at.isoformat(),
            })

        except (TypeError, ValueError, OverflowError, OSError):
            continue

    history = _clean_history(history)

    if not history:
        raise MarketHistoryError(
            "No valid historical prices were returned by CoinGecko."
        )

    return history


def _fetch_local_history(coin_id, days):
    """Retrieve available historical snapshots from MySQL."""

    current_time = datetime.now(timezone.utc).replace(tzinfo=None)
    cutoff = current_time - timedelta(days=days)

    query = text("""
        SELECT
            m.price_inr,
            m.recorded_at
        FROM market_data AS m
        INNER JOIN cryptocurrencies AS c
            ON c.crypto_id = m.crypto_id
        WHERE
            c.coingecko_id = :coin_id
            AND c.is_active = 1
            AND m.recorded_at >= :cutoff
            AND m.recorded_at <= :current_time
        ORDER BY m.recorded_at ASC
    """)

    with engine.connect() as connection:
        rows = connection.execute(
            query,
            {
                "coin_id": coin_id,
                "cutoff": cutoff,
                "current_time": current_time,
            },
        ).fetchall()

    history = []

    for row in rows:
        try:
            recorded_at = row.recorded_at

            if recorded_at.tzinfo is None:
                recorded_at = recorded_at.replace(tzinfo=timezone.utc)
            else:
                recorded_at = recorded_at.astimezone(timezone.utc)

            history.append({
                "price_inr": float(row.price_inr),
                "recorded_at": recorded_at.isoformat(),
            })

        except (AttributeError, TypeError, ValueError, OverflowError):
            continue

    return _clean_history(history)


def _build_success_result(coin_id, days, history, source, note):
    return {
        "status": "success",
        "coin": coin_id,
        "period_days": days,
        "count": len(history),
        "history": history,
        "source": source,
        "cached": False,
        "stale": False,
        "data_note": note,
    }


def _load_market_history(coin_id, days):
    """Load history with API, stale-cache and local database fallbacks."""

    api_error = None

    try:
        history = _fetch_coingecko_history(coin_id, days)

        result = _build_success_result(
            coin_id,
            days,
            history,
            "CoinGecko Historical API",
            (
                "Historical prices supplied by CoinGecko. "
                "These are market observations, not predictions."
            ),
        )

        _save_history_cache(
            coin_id,
            days,
            result,
            CACHE_SECONDS,
        )

        return result

    except (
        requests.RequestException,
        ValueError,
        MarketHistoryError,
    ) as error:
        api_error = str(error)

    # Prefer previously downloaded API observations.
    stale_result = _get_stale_cached_history(coin_id, days)

    if stale_result:
        stale_result["data_note"] = (
            "CoinGecko historical data could not currently be refreshed. "
            "Showing previously cached observations. "
            f"API details: {api_error}"
        )
        return stale_result

    # If no API cache exists, try available MySQL snapshots.
    try:
        history = _fetch_local_history(coin_id, days)

    except Exception as error:
        raise MarketHistoryError(
            "Historical API and local database are unavailable."
        ) from error

    if history:
        result = _build_success_result(
            coin_id,
            days,
            history,
            "Local MySQL snapshots",
            (
                "CoinGecko historical API was unavailable. "
                "Showing locally collected market snapshots instead. "
                "Local snapshot frequency may be limited. "
                f"API details: {api_error}"
            ),
        )

        _save_history_cache(
            coin_id,
            days,
            result,
            LOCAL_CACHE_SECONDS,
        )

        return result

    result = {
        "status": "no_data",
        "coin": coin_id,
        "period_days": days,
        "count": 0,
        "history": [],
        "source": "No historical data available",
        "cached": False,
        "stale": False,
        "data_note": (
            "CoinGecko historical API was unavailable and "
            "no local snapshots were found for this period. "
            f"API details: {api_error}"
        ),
    }

    _save_history_cache(
        coin_id,
        days,
        result,
        EMPTY_CACHE_SECONDS,
    )

    return result


def get_market_history(coin_id, days):
    """
    Return historical INR prices.

    Successful API results, local results and empty results are cached.
    Concurrent requests for the same coin and period share one operation.
    """

    coin_id = _validate_coin_id(coin_id)
    days = _validate_days(days)

    cached_result = _get_cached_history(coin_id, days)

    if cached_result:
        return cached_result

    key = (coin_id, days)

    with _inflight_lock:
        future = _inflight_requests.get(key)

        if future is None:
            future = Future()
            _inflight_requests[key] = future
            is_request_owner = True
        else:
            is_request_owner = False

    # Other callers wait for the existing request instead of
    # generating another CoinGecko request.
    if not is_request_owner:
        return _copy_result(future.result())

    try:
        result = _load_market_history(coin_id, days)
        future.set_result(result)
        return _copy_result(result)

    except Exception as error:
        future.set_exception(error)
        raise

    finally:
        with _inflight_lock:
            if _inflight_requests.get(key) is future:
                del _inflight_requests[key]
