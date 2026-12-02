import math
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation

from sqlalchemy import text

from database import engine


def _decimal_value(value, field_name, required=False, allow_zero=True):
    if value is None:
        if required:
            raise ValueError(f"{field_name} is required.")
        return None

    try:
        number = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        if required:
            raise ValueError(f"{field_name} is invalid.")
        return None

    if not number.is_finite():
        if required:
            raise ValueError(f"{field_name} must be finite.")
        return None

    if number < 0 or (not allow_zero and number == 0):
        if required:
            raise ValueError(f"{field_name} must be positive.")
        return None

    return number


def _get_recorded_at(value):
    if not value:
        return datetime.now(timezone.utc).replace(
            tzinfo=None,
            microsecond=0,
        )

    try:
        recorded_at = datetime.fromisoformat(
            str(value).replace("Z", "+00:00")
        )
    except (TypeError, ValueError) as error:
        raise ValueError("Invalid market-data timestamp.") from error

    if recorded_at.tzinfo is None:
        raise ValueError("Market-data timestamp must include a timezone.")

    return recorded_at.astimezone(timezone.utc).replace(
        tzinfo=None,
        microsecond=0,
    )


def save_market_data(market_data):
    """
    Save validated cryptocurrency records and market snapshots.
    Database uniqueness prevents duplicate crypto/time combinations.
    """

    if not isinstance(market_data, dict):
        raise ValueError("Invalid market-data payload.")

    coins = market_data.get("coins")

    if not isinstance(coins, list) or not coins:
        raise ValueError("No cryptocurrency records received.")

    recorded_at = _get_recorded_at(market_data.get("fetched_at"))

    saved_count = 0
    skipped_count = 0
    invalid_count = 0

    with engine.begin() as connection:
        for coin in coins:
            if not isinstance(coin, dict):
                skipped_count += 1
                invalid_count += 1
                continue

            coingecko_id = str(coin.get("id") or "").strip()
            name = str(coin.get("name") or "").strip()
            symbol = str(coin.get("symbol") or "").strip().lower()

            if (
                not coingecko_id
                or len(coingecko_id) > 100
                or not name
                or len(name) > 100
                or not symbol
                or len(symbol) > 20
            ):
                skipped_count += 1
                invalid_count += 1
                continue

            try:
                price = _decimal_value(
                    coin.get("current_price"),
                    "Price",
                    required=True,
                    allow_zero=False,
                )

                market_cap = _decimal_value(
                    coin.get("market_cap"),
                    "Market cap",
                )

                volume = _decimal_value(
                    coin.get("total_volume"),
                    "Total volume",
                )

                price_change = None
                if coin.get("price_change_percentage_24h") is not None:
                    try:
                        candidate = float(
                            coin["price_change_percentage_24h"]
                        )
                        if math.isfinite(candidate):
                            price_change = Decimal(str(candidate))
                    except (TypeError, ValueError, OverflowError):
                        price_change = None

            except ValueError:
                skipped_count += 1
                invalid_count += 1
                continue

            image_url = coin.get("image")
            if not isinstance(image_url, str):
                image_url = None
            elif len(image_url) > 500:
                image_url = image_url[:500]

            connection.execute(
                text("""
                    INSERT INTO cryptocurrencies
                    (
                        coingecko_id,
                        name,
                        symbol,
                        image_url,
                        is_active
                    )
                    VALUES
                    (
                        :coingecko_id,
                        :name,
                        :symbol,
                        :image_url,
                        1
                    )
                    ON DUPLICATE KEY UPDATE
                        name = VALUES(name),
                        symbol = VALUES(symbol),
                        image_url = VALUES(image_url),
                        is_active = 1
                """),
                {
                    "coingecko_id": coingecko_id,
                    "name": name,
                    "symbol": symbol,
                    "image_url": image_url,
                },
            )

            crypto_row = connection.execute(
                text("""
                    SELECT crypto_id
                    FROM cryptocurrencies
                    WHERE coingecko_id = :coingecko_id
                """),
                {"coingecko_id": coingecko_id},
            ).fetchone()

            if not crypto_row:
                skipped_count += 1
                continue

            result = connection.execute(
                text("""
                    INSERT IGNORE INTO market_data
                    (
                        crypto_id,
                        price_inr,
                        market_cap_inr,
                        total_volume_inr,
                        price_change_24h,
                        recorded_at,
                        data_source
                    )
                    VALUES
                    (
                        :crypto_id,
                        :price_inr,
                        :market_cap_inr,
                        :total_volume_inr,
                        :price_change_24h,
                        :recorded_at,
                        'CoinGecko'
                    )
                """),
                {
                    "crypto_id": crypto_row[0],
                    "price_inr": price,
                    "market_cap_inr": market_cap,
                    "total_volume_inr": volume,
                    "price_change_24h": price_change,
                    "recorded_at": recorded_at,
                },
            )

            if result.rowcount == 1:
                saved_count += 1
            else:
                skipped_count += 1

    return {
        "saved_count": saved_count,
        "skipped_count": skipped_count,
        "invalid_count": invalid_count,
        "total_received": len(coins),
        "source": "CoinGecko",
        "currency": market_data.get("currency", "INR"),
        "recorded_at": recorded_at.isoformat(),
    }