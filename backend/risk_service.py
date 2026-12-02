import json
import math
from datetime import date, datetime, timezone

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from database import engine
from market_history_service import get_market_history, MarketHistoryError


ANNUALIZATION_DAYS = 365
MINIMUM_DAILY_RETURNS = 7

VOLATILITY_THRESHOLDS = {
    "low": 30.0,
    "moderate": 60.0,
    "high": 100.0,
}

DRAWDOWN_THRESHOLDS = {
    "low": 10.0,
    "moderate": 20.0,
    "high": 40.0,
}


class RiskAssessmentError(Exception):
    """Raised when a risk assessment cannot be completed."""


def _parse_timestamp(value):
    if isinstance(value, datetime):
        parsed = value
    elif isinstance(value, str):
        try:
            parsed = datetime.fromisoformat(
                value.replace("Z", "+00:00")
            )
        except ValueError:
            return None
    else:
        return None

    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)

    return parsed.astimezone(timezone.utc)


def _valid_price(value):
    try:
        price = float(value)
    except (TypeError, ValueError):
        return None

    if not math.isfinite(price) or price <= 0:
        return None

    return price


def _prepare_observations(history):
    observations = []

    if not isinstance(history, list):
        return observations

    for item in history:
        if not isinstance(item, dict):
            continue

        timestamp = _parse_timestamp(item.get("recorded_at"))
        price = _valid_price(item.get("price_inr"))

        if timestamp is None or price is None:
            continue

        observations.append({
            "timestamp": timestamp,
            "price": price,
        })

    observations.sort(key=lambda item: item["timestamp"])

    return observations


def _daily_closing_prices(observations):
    daily_closes = {}

    for item in observations:
        day = item["timestamp"].date()
        daily_closes[day] = item["price"]

    return [
        {
            "date": day,
            "price": daily_closes[day],
        }
        for day in sorted(daily_closes)
    ]


def _calculate_maximum_drawdown(observations):
    peak = None
    maximum_drawdown = 0.0

    for item in observations:
        price = item["price"]

        if peak is None or price > peak:
            peak = price

        drawdown = (price / peak) - 1.0

        if drawdown < maximum_drawdown:
            maximum_drawdown = drawdown

    return abs(maximum_drawdown)


def _calculate_daily_volatility(daily_closes):
    returns = []

    for index in range(1, len(daily_closes)):
        previous_price = daily_closes[index - 1]["price"]
        current_price = daily_closes[index]["price"]

        if previous_price <= 0:
            continue

        daily_return = (current_price / previous_price) - 1.0

        if math.isfinite(daily_return):
            returns.append(daily_return)

    if len(returns) < MINIMUM_DAILY_RETURNS:
        raise RiskAssessmentError(
            "Not enough daily observations for a reliable volatility "
            f"calculation. At least {MINIMUM_DAILY_RETURNS} daily returns "
            f"are required; only {len(returns)} are available. "
            "Try a longer historical period."
        )

    mean_return = sum(returns) / len(returns)

    variance = sum(
        (value - mean_return) ** 2
        for value in returns
    ) / (len(returns) - 1)

    daily_standard_deviation = math.sqrt(variance)

    annualized_volatility = (
        daily_standard_deviation * math.sqrt(ANNUALIZATION_DAYS)
    )

    return {
        "daily_returns": returns,
        "daily_return_count": len(returns),
        "daily_volatility": daily_standard_deviation,
        "annualized_volatility": annualized_volatility,
    }


def _volatility_level(volatility_percent):
    if volatility_percent < VOLATILITY_THRESHOLDS["low"]:
        return "Low"

    if volatility_percent < VOLATILITY_THRESHOLDS["moderate"]:
        return "Moderate"

    if volatility_percent < VOLATILITY_THRESHOLDS["high"]:
        return "High"

    return "Very High"


def _drawdown_level(drawdown_percent):
    if drawdown_percent < DRAWDOWN_THRESHOLDS["low"]:
        return "Low"

    if drawdown_percent < DRAWDOWN_THRESHOLDS["moderate"]:
        return "Moderate"

    if drawdown_percent < DRAWDOWN_THRESHOLDS["high"]:
        return "High"

    return "Very High"


def _risk_rank(level):
    ranks = {
        "Low": 1,
        "Moderate": 2,
        "High": 3,
        "Very High": 4,
    }

    return ranks[level]


def _classify_risk(volatility_percent, drawdown_percent):
    volatility_level = _volatility_level(volatility_percent)
    drawdown_level = _drawdown_level(drawdown_percent)

    overall_level = (
        volatility_level
        if _risk_rank(volatility_level) >= _risk_rank(drawdown_level)
        else drawdown_level
    )

    return {
        "overall": overall_level,
        "volatility": volatility_level,
        "drawdown": drawdown_level,
    }


def _get_crypto_record(coin_id):
    with engine.connect() as connection:
        result = connection.execute(
            text("""
                SELECT crypto_id, coingecko_id, name, symbol
                FROM cryptocurrencies
                WHERE coingecko_id = :coin_id
                  AND is_active = 1
                LIMIT 1
            """),
            {"coin_id": coin_id},
        )

        row = result.mappings().first()

    if row is None:
        raise RiskAssessmentError(
            "This cryptocurrency is not available in the tracked assets list. "
            "Refresh market data and try again."
        )

    return dict(row)


def _save_assessment(
    crypto_id,
    volatility,
    maximum_drawdown,
    risk_level,
    details,
):
    with engine.begin() as connection:
        result = connection.execute(
            text("""
                INSERT INTO risk_assessments (
                    user_id,
                    crypto_id,
                    volatility,
                    max_drawdown,
                    risk_level,
                    assessment_details
                )
                VALUES (
                    NULL,
                    :crypto_id,
                    :volatility,
                    :maximum_drawdown,
                    :risk_level,
                    :assessment_details
                )
            """),
            {
                "crypto_id": crypto_id,
                "volatility": volatility,
                "maximum_drawdown": maximum_drawdown,
                "risk_level": risk_level,
                "assessment_details": json.dumps(details),
            },
        )

        return result.lastrowid


def assess_cryptocurrency_risk(coin_id, days):
    if not isinstance(coin_id, str) or not coin_id.strip():
        raise RiskAssessmentError(
            "A cryptocurrency ID is required."
        )

    if days not in {7, 30, 90}:
        raise RiskAssessmentError(
            "Risk assessment supports 7, 30 and 90-day periods."
        )

    coin_id = coin_id.strip().lower()

    try:
        coin = _get_crypto_record(coin_id)

        historical_data = get_market_history(coin_id, days)

        if historical_data.get("status") == "not_found":
            raise RiskAssessmentError(
                "No historical data was found for this cryptocurrency."
            )

        observations = _prepare_observations(
            historical_data.get("history", [])
        )

        if len(observations) < 2:
            raise RiskAssessmentError(
                "There are not enough valid historical price observations."
            )

        daily_closes = _daily_closing_prices(observations)

        volatility_data = _calculate_daily_volatility(daily_closes)

        maximum_drawdown = _calculate_maximum_drawdown(
            observations
        )

        annualized_volatility = volatility_data[
            "annualized_volatility"
        ]

        volatility_percent = annualized_volatility * 100.0
        drawdown_percent = maximum_drawdown * 100.0

        classification = _classify_risk(
            volatility_percent,
            drawdown_percent,
        )

        details = {
            "period_days": days,
            "data_source": historical_data.get(
                "source",
                "Historical market data",
            ),
            "valid_price_observations": len(observations),
            "daily_closing_observations": len(daily_closes),
            "daily_return_observations": volatility_data[
                "daily_return_count"
            ],
            "annualization_days": ANNUALIZATION_DAYS,
            "annualized_volatility_percent": round(
                volatility_percent,
                4,
            ),
            "daily_volatility_percent": round(
                volatility_data["daily_volatility"] * 100.0,
                4,
            ),
            "maximum_drawdown_percent": round(
                drawdown_percent,
                4,
            ),
            "volatility_classification": classification["volatility"],
            "drawdown_classification": classification["drawdown"],
            "methodology": (
                "Annualized volatility is calculated from daily closing "
                "price returns using sample standard deviation multiplied "
                "by the square root of 365. Maximum drawdown is calculated "
                "from chronological historical price observations."
            ),
            "classification_note": (
                "Risk thresholds are project-defined analytical "
                "heuristics and are not universal financial standards."
            ),
        }

        assessment_id = _save_assessment(
            crypto_id=coin["crypto_id"],
            volatility=annualized_volatility,
            maximum_drawdown=maximum_drawdown,
            risk_level=classification["overall"],
            details=details,
        )

        return {
            "assessment_id": assessment_id,
            "coin": {
                "id": coin["coingecko_id"],
                "name": coin["name"],
                "symbol": coin["symbol"],
            },
            "period_days": days,
            "risk_level": classification["overall"],
            "volatility": {
                "daily_percent": round(
                    volatility_data["daily_volatility"] * 100.0,
                    4,
                ),
                "annualized_percent": round(
                    volatility_percent,
                    4,
                ),
                "classification": classification["volatility"],
            },
            "maximum_drawdown": {
                "percent": round(drawdown_percent, 4),
                "classification": classification["drawdown"],
            },
            "observations": {
                "price_points": len(observations),
                "daily_closes": len(daily_closes),
                "daily_returns": volatility_data[
                    "daily_return_count"
                ],
            },
            "data_source": historical_data.get(
                "source",
                "Historical market data",
            ),
            "assessed_at": datetime.now(
                timezone.utc
            ).isoformat(),
            "methodology": details["methodology"],
            "classification_note": details["classification_note"],
        }

    except (RiskAssessmentError, MarketHistoryError):
        raise

    except SQLAlchemyError as error:
        raise RiskAssessmentError(
            "A database operation failed while processing the assessment."
        ) from error


def get_risk_assessment_history(coin_id, limit=10):
    if not isinstance(coin_id, str) or not coin_id.strip():
        raise RiskAssessmentError(
            "A cryptocurrency ID is required."
        )

    if limit < 1 or limit > 50:
        raise RiskAssessmentError(
            "The history limit must be between 1 and 50."
        )

    try:
        with engine.connect() as connection:
            result = connection.execute(
                text("""
                    SELECT
                        ra.assessment_id,
                        c.coingecko_id,
                        c.name,
                        c.symbol,
                        ra.volatility,
                        ra.max_drawdown,
                        ra.risk_level,
                        ra.assessment_details,
                        ra.assessed_at
                    FROM risk_assessments ra
                    INNER JOIN cryptocurrencies c
                        ON c.crypto_id = ra.crypto_id
                    WHERE c.coingecko_id = :coin_id
                    ORDER BY ra.assessed_at DESC
                    LIMIT :limit
                """),
                {
                    "coin_id": coin_id.strip().lower(),
                    "limit": limit,
                },
            )

            rows = result.mappings().all()

        history = []

        for row in rows:
            details = row["assessment_details"]

            if isinstance(details, str):
                try:
                    details = json.loads(details)
                except json.JSONDecodeError:
                    details = {}

            history.append({
                "assessment_id": row["assessment_id"],
                "coin": {
                    "id": row["coingecko_id"],
                    "name": row["name"],
                    "symbol": row["symbol"],
                },
                "volatility_percent": (
                    float(row["volatility"]) * 100.0
                    if row["volatility"] is not None
                    else None
                ),
                "maximum_drawdown_percent": (
                    float(row["max_drawdown"]) * 100.0
                    if row["max_drawdown"] is not None
                    else None
                ),
                "risk_level": row["risk_level"],
                "details": details or {},
                "assessed_at": (
                    row["assessed_at"].isoformat()
                    if row["assessed_at"]
                    else None
                ),
            })

        return history

    except SQLAlchemyError as error:
        raise RiskAssessmentError(
            "Unable to retrieve risk assessment history."
        ) from error