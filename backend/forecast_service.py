
import logging
import math
import time
from datetime import datetime, timezone

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sqlalchemy import text

from database import engine
from market_history_service import get_market_history, MarketHistoryError


logger = logging.getLogger(__name__)

HORIZONS = {
    "1d": 24,
    "7d": 168,
    "30d": 720,
}

HISTORY_DAYS = 90
MIN_TRAIN_ROWS = 100
MIN_TEST_ROWS = 20
MIN_HOURLY_ROWS = 1000
CACHE_SECONDS = 600

_forecast_cache = {}


class ForecastError(Exception):
    """Raised when a forecast cannot be generated safely."""


def _build_hourly_series(history):
    """Clean historical INR prices and produce a regular hourly series."""

    if not isinstance(history, list) or len(history) < 200:
        raise ForecastError(
            "Insufficient historical observations. "
            "At least 200 valid observations are required."
        )

    frame = pd.DataFrame(history)

    required_columns = {"recorded_at", "price_inr"}
    if not required_columns.issubset(frame.columns):
        raise ForecastError(
            "Historical data has an unexpected structure."
        )

    frame["recorded_at"] = pd.to_datetime(
        frame["recorded_at"],
        utc=True,
        errors="coerce",
    )

    frame["price_inr"] = pd.to_numeric(
        frame["price_inr"],
        errors="coerce",
    )

    frame = frame.dropna(
        subset=["recorded_at", "price_inr"]
    )

    frame = frame[frame["price_inr"] > 0]
    frame = frame.sort_values("recorded_at")

    frame = frame.drop_duplicates(
        subset=["recorded_at"],
        keep="last",
    )

    if len(frame) < 200:
        raise ForecastError(
            "Too few valid historical prices remain after cleaning."
        )

    hourly = (
        frame.set_index("recorded_at")["price_inr"]
        .resample("1h")
        .last()
    )

    # Fill only short gaps. Do not interpolate across long missing periods.
    hourly = hourly.ffill(limit=2).dropna()

    if len(hourly) < MIN_HOURLY_ROWS:
        raise ForecastError(
            f"At least {MIN_HOURLY_ROWS:,} usable hourly observations "
            "are required. Try again when more historical data is available."
        )

    values = hourly.to_numpy(dtype=float)

    if not np.isfinite(values).all() or np.any(values <= 0):
        raise ForecastError(
            "Historical prices contain invalid numeric values."
        )

    return hourly.astype(float)


def _make_features(prices):
    """Build features using only the current and earlier observations."""

    log_prices = np.log(prices)

    features = pd.DataFrame(index=log_prices.index)
    features["current_log_price"] = log_prices

    for lag in (1, 2, 3, 6, 12, 24, 48, 72, 168):
        features[f"lag_{lag}"] = log_prices.shift(lag)

    returns = log_prices.diff()

    for window in (24, 72, 168):
        features[f"return_mean_{window}"] = (
            returns.rolling(window).mean()
        )

        features[f"return_std_{window}"] = (
            returns.rolling(window).std()
        )

        features[f"price_mean_{window}"] = (
            log_prices.rolling(window).mean()
        )

    return features.replace(
        [np.inf, -np.inf],
        np.nan,
    )


def _metrics(actual, predicted):
    """Calculate validation metrics in INR."""

    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)

    errors = predicted - actual

    mae = float(np.mean(np.abs(errors)))
    rmse = float(np.sqrt(np.mean(errors ** 2)))

    nonzero = np.abs(actual) > 1e-12

    mape = (
        float(
            np.mean(
                np.abs(errors[nonzero] / actual[nonzero])
            ) * 100
        )
        if np.any(nonzero)
        else None
    )

    return {
        "mae_inr": round(mae, 4),
        "rmse_inr": round(rmse, 4),
        "mape_percent": (
            round(mape, 4)
            if mape is not None
            else None
        ),
    }


def _train_and_forecast(prices, horizon_hours):
    """Train candidates, evaluate chronologically, and select by RMSE."""

    features = _make_features(prices)
    target = np.log(prices).shift(-horizon_hours)

    dataset = features.copy()
    dataset["target"] = target
    dataset = dataset.dropna()

    if len(dataset) < MIN_TRAIN_ROWS + MIN_TEST_ROWS:
        raise ForecastError(
            "There is not enough clean training data for this forecast horizon."
        )

    feature_columns = list(features.columns)
    split_index = int(len(dataset) * 0.80)

    # Purge training rows whose future targets overlap the test period.
    train_end = split_index - horizon_hours

    if train_end < MIN_TRAIN_ROWS:
        raise ForecastError(
            "Not enough training observations after chronological "
            "validation for this forecast horizon."
        )

    train = dataset.iloc[:train_end]
    test = dataset.iloc[split_index:]

    if len(test) < MIN_TEST_ROWS:
        raise ForecastError(
            "Not enough independent test observations to evaluate this horizon."
        )

    x_train = train[feature_columns].to_numpy(dtype=float)
    y_train = train["target"].to_numpy(dtype=float)

    x_test = test[feature_columns].to_numpy(dtype=float)
    y_test = test["target"].to_numpy(dtype=float)

    actual_prices = np.exp(y_test)

    # The naive baseline predicts that the price at the forecast origin
    # remains unchanged throughout the selected horizon.
    naive_prices = np.exp(
        test["current_log_price"].to_numpy(dtype=float)
    )

    evaluations = {
        "Naive Baseline": _metrics(
            actual_prices,
            naive_prices,
        )
    }

    models = {
        "Linear Regression": LinearRegression(),
        "Random Forest": RandomForestRegressor(
            n_estimators=180,
            max_depth=10,
            min_samples_leaf=3,
            random_state=42,
            n_jobs=-1,
        ),
    }

    for name, model in models.items():
        model.fit(x_train, y_train)

        predicted_prices = np.exp(
            model.predict(x_test)
        )

        if not np.isfinite(predicted_prices).all():
            raise ForecastError(
                f"{name} produced invalid validation predictions."
            )

        evaluations[name] = _metrics(
            actual_prices,
            predicted_prices,
        )

    # Compare ALL candidates, including the naive baseline.
    selected_model_name = min(
        evaluations,
        key=lambda name: evaluations[name]["rmse_inr"],
    )

    latest_features = features.dropna().iloc[[-1]]
    latest_price = float(prices.iloc[-1])

    if selected_model_name == "Naive Baseline":
        # No ML fitting is needed when the baseline wins.
        forecast_price = latest_price
    else:
        selected_model = models[selected_model_name]

        # Refit the selected ML model on all labelled observations.
        all_x = dataset[feature_columns].to_numpy(dtype=float)
        all_y = dataset["target"].to_numpy(dtype=float)

        selected_model.fit(all_x, all_y)

        forecast_log_price = float(
            selected_model.predict(
                latest_features[feature_columns].to_numpy(
                    dtype=float
                )
            )[0]
        )

        if (
            not math.isfinite(forecast_log_price)
            or abs(forecast_log_price) > 700
        ):
            raise ForecastError(
                "The model produced an invalid forecast."
            )

        forecast_price = float(np.exp(forecast_log_price))

    if (
        not math.isfinite(forecast_price)
        or forecast_price <= 0
    ):
        raise ForecastError(
            "The selected model produced an invalid forecast price."
        )

    selected_metrics = evaluations[selected_model_name]

    return {
        "predicted_price_inr": forecast_price,
        "current_price_inr": latest_price,
        "model_name": selected_model_name,
        "model_metrics": selected_metrics,
        "baseline_metrics": evaluations["Naive Baseline"],
        "model_comparison": evaluations,
        "training_observations": int(len(train)),
        "testing_observations": int(len(test)),
        "validation_method": (
            "Chronological holdout with horizon purge"
        ),
    }


def _save_prediction(coin_id, horizon, result):
    """Persist the generated forecast in the existing MySQL table."""

    query = text("""
        INSERT INTO price_predictions (
            crypto_id,
            model_name,
            forecast_horizon,
            predicted_price_inr,
            probability_up,
            probability_down,
            model_mae,
            model_rmse,
            prediction_status
        )
        SELECT
            crypto_id,
            :model_name,
            :forecast_horizon,
            :predicted_price,
            NULL,
            NULL,
            :model_mae,
            :model_rmse,
            'available'
        FROM cryptocurrencies
        WHERE coingecko_id = :coin_id
          AND is_active = 1
        LIMIT 1
    """)

    with engine.begin() as connection:
        saved = connection.execute(
            query,
            {
                "coin_id": coin_id,
                "model_name": result["model_name"],
                "forecast_horizon": horizon,
                "predicted_price": result["predicted_price_inr"],
                "model_mae": result["model_metrics"]["mae_inr"],
                "model_rmse": result["model_metrics"]["rmse_inr"],
            },
        )

        if saved.rowcount != 1:
            raise ForecastError(
                "This cryptocurrency is not registered in the local database. "
                "Synchronize market data and try again."
            )


def generate_forecast(coin_id, horizon):
    """Generate, evaluate, save, and return a forecast."""

    coin_id = str(coin_id or "").strip().lower()
    horizon = str(horizon or "").strip().lower()

    if not coin_id or len(coin_id) > 100:
        raise ForecastError(
            "A valid cryptocurrency ID is required."
        )

    if horizon not in HORIZONS:
        raise ForecastError(
            "Supported forecast horizons are 1d, 7d and 30d."
        )

    cache_key = (coin_id, horizon)
    now = time.monotonic()

    cached = _forecast_cache.get(cache_key)

    if cached and now < cached["expires_at"]:
        return {
            **cached["result"],
            "cached": True,
        }

    try:
        historical = get_market_history(
            coin_id,
            HISTORY_DAYS,
        )
    except MarketHistoryError as error:
        raise ForecastError(str(error)) from error

    if historical.get("status") != "success":
        raise ForecastError(
            "Historical prices are unavailable for this cryptocurrency."
        )

    prices = _build_hourly_series(
        historical.get("history")
    )

    result = _train_and_forecast(
        prices,
        HORIZONS[horizon],
    )

    _save_prediction(
        coin_id,
        horizon,
        result,
    )

    observations = prices.tail(168)

    history_points = [
        {
            "recorded_at": timestamp.isoformat(),
            "price_inr": round(float(price), 4),
            "type": "historical",
        }
        for timestamp, price in observations.items()
    ]

    generated_at = datetime.now(
        timezone.utc
    ).isoformat()

    forecast_point = {
        "recorded_at": (
            prices.index[-1]
            + pd.Timedelta(hours=HORIZONS[horizon])
        ).isoformat(),
        "price_inr": round(
            result["predicted_price_inr"],
            4,
        ),
        "type": "forecast",
    }

    response = {
        "status": "success",
        "coin_id": coin_id,
        "horizon": horizon,
        "horizon_hours": HORIZONS[horizon],
        "generated_at": generated_at,
        "source": historical.get(
            "source",
            "Historical market data",
        ),
        "historical_observations": int(len(prices)),
        "current_price_inr": round(
            result["current_price_inr"],
            4,
        ),
        "predicted_price_inr": round(
            result["predicted_price_inr"],
            4,
        ),
        "predicted_change_percent": round(
            (
                result["predicted_price_inr"]
                / result["current_price_inr"]
                - 1
            ) * 100,
            4,
        ),
        "selected_model": result["model_name"],
        "metrics": result["model_metrics"],
        "baseline_metrics": result["baseline_metrics"],
        "model_comparison": result["model_comparison"],
        "training_observations": result["training_observations"],
        "testing_observations": result["testing_observations"],
        "validation_method": result["validation_method"],
        "probability_up": None,
        "probability_down": None,
        "chart": history_points + [forecast_point],
        "cached": False,
        "disclaimer": (
            "Experimental machine-learning estimate, not a guaranteed price "
            "or investment recommendation. Historical validation metrics "
            "do not guarantee future model performance."
        ),
    }

    _forecast_cache[cache_key] = {
        "result": response,
        "expires_at": time.monotonic() + CACHE_SECONDS,
    }

    return response


def get_forecast_history(coin_id, limit=10):
    """Return saved forecasts for a cryptocurrency."""

    coin_id = str(coin_id or "").strip().lower()

    if not coin_id or len(coin_id) > 100:
        raise ForecastError(
            "A valid cryptocurrency ID is required."
        )

    if not isinstance(limit, int) or not 1 <= limit <= 50:
        raise ForecastError(
            "History limit must be between 1 and 50."
        )

    query = text("""
        SELECT
            p.prediction_id,
            p.model_name,
            p.forecast_horizon,
            p.predicted_price_inr,
            p.model_mae,
            p.model_rmse,
            p.prediction_status,
            p.predicted_at
        FROM price_predictions AS p
        INNER JOIN cryptocurrencies AS c
            ON c.crypto_id = p.crypto_id
        WHERE c.coingecko_id = :coin_id
        ORDER BY p.predicted_at DESC
        LIMIT :limit
    """)

    with engine.connect() as connection:
        rows = connection.execute(
            query,
            {
                "coin_id": coin_id,
                "limit": limit,
            },
        ).mappings().all()

    return [
        {
            "prediction_id": row["prediction_id"],
            "model_name": row["model_name"],
            "horizon": row["forecast_horizon"],
            "predicted_price_inr": (
                float(row["predicted_price_inr"])
                if row["predicted_price_inr"] is not None
                else None
            ),
            "mae_inr": (
                float(row["model_mae"])
                if row["model_mae"] is not None
                else None
            ),
            "rmse_inr": (
                float(row["model_rmse"])
                if row["model_rmse"] is not None
                else None
            ),
            "status": row["prediction_status"],
            "predicted_at": (
                row["predicted_at"].isoformat()
                if row["predicted_at"]
                else None
            ),
        }
        for row in rows
    ]
