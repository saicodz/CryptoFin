import os
from io import BytesIO

import pandas as pd

from flask import Flask, jsonify, request, send_file
from flask_cors import CORS
from werkzeug.utils import secure_filename
from sqlalchemy.exc import SQLAlchemyError

from database import test_database_connection
from auth_routes import auth_bp

from market_service import get_market_prices, MarketDataError
from market_repository import save_market_data
from market_history_service import get_market_history, MarketHistoryError

from risk_service import (
    assess_cryptocurrency_risk,
    get_risk_assessment_history,
    RiskAssessmentError,
)

from forecast_service import (
    generate_forecast,
    get_forecast_history,
    ForecastError,
)

from fraud_service import (
    analyze_fraud_dataset,
    FraudDetectionError,
)

from fraud_repository import (
    save_fraud_analysis,
    get_fraud_analysis_history,
    get_fraud_analysis_by_id,
    FraudRepositoryError,
)

from fraud_report_service import (
    generate_fraud_pdf,
    FraudReportError,
)


app = Flask(__name__)
app.register_blueprint(auth_bp)

app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024

frontend_url = os.getenv("FRONTEND_URL", "").strip().rstrip("/")
allowed_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]

if frontend_url:
    allowed_origins.append(frontend_url)

CORS(
    app,
    resources={
        r"/api/*": {
            "origins": allowed_origins
        }
    }
)


@app.errorhandler(413)
def request_too_large(error):
    return jsonify({
        "application": "CryptoFin",
        "status": "error",
        "message": "The uploaded file exceeds the 10 MB limit.",
    }), 413


@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "application": "CryptoFin",
        "message": "CryptoFin backend is running",
        "status": "success",
    }), 200


@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({
        "application": "CryptoFin",
        "backend": "Flask",
        "status": "healthy",
    }), 200


@app.route("/api/db-health", methods=["GET"])
def database_health():
    try:
        return jsonify({
            "application": "CryptoFin",
            "database_connection": test_database_connection(),
        }), 200

    except SQLAlchemyError:
        app.logger.exception("Database connection failed")
        return jsonify({
            "application": "CryptoFin",
            "database_connection": {
                "status": "error",
                "message": "Unable to connect to the database.",
            },
        }), 503


@app.route("/api/market/prices", methods=["GET"])
def market_prices():
    try:
        return jsonify({
            "application": "CryptoFin",
            "market_data": get_market_prices(),
        }), 200

    except MarketDataError:
        app.logger.exception("CoinGecko market-data request failed")
        return jsonify({
            "application": "CryptoFin",
            "market_data": {
                "status": "error",
                "message": "Market data is temporarily unavailable.",
            },
        }), 502


@app.route("/api/market/sync", methods=["POST"])
def sync_market_data():
    try:
        market_data = get_market_prices()

        if market_data.get("stale"):
            return jsonify({
                "application": "CryptoFin",
                "status": "warning",
                "message": (
                    "CoinGecko is unavailable. "
                    "No new market snapshot was saved."
                ),
            }), 503

        result = save_market_data(market_data)

        return jsonify({
            "application": "CryptoFin",
            "status": "success",
            "message": "Market data synchronization completed.",
            "database": result,
        }), 200

    except MarketDataError:
        app.logger.exception("Market data retrieval failed")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Unable to retrieve market data.",
        }), 502

    except (SQLAlchemyError, ValueError):
        app.logger.exception("Market data database operation failed")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Unable to save market data.",
        }), 500

    except Exception:
        app.logger.exception("Unexpected market synchronization error")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "An unexpected error occurred.",
        }), 500


@app.route("/api/market/history", methods=["GET"])
def market_history():
    coin_id = request.args.get("coin", "").strip()

    if not coin_id:
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Please provide a cryptocurrency ID using coin.",
        }), 400

    try:
        days = int(request.args.get("days", "7"))

        if days not in {1, 7, 30, 60, 90}:
            return jsonify({
                "application": "CryptoFin",
                "status": "error",
                "message": (
                    "Supported periods are 1, 7, 30, 60 and 90 days."
                ),
            }), 400

        result = get_market_history(coin_id, days)
        status_code = 404 if result["status"] == "not_found" else 200

        return jsonify({
            "application": "CryptoFin",
            "historical_data": result,
        }), status_code

    except (ValueError, TypeError):
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "The selected period must be a valid number.",
        }), 400

    except (MarketHistoryError, SQLAlchemyError):
        app.logger.exception("Historical market data retrieval failed")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Unable to retrieve historical market data.",
        }), 500

    except Exception:
        app.logger.exception("Unexpected historical data error")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "An unexpected error occurred.",
        }), 500


@app.route("/api/risk/assess", methods=["POST"])
def risk_assessment():
    payload = request.get_json(silent=True)

    if not isinstance(payload, dict):
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "A valid JSON request body is required.",
        }), 400

    try:
        days = int(payload.get("days", 30))

        if days not in {7, 30, 90}:
            return jsonify({
                "application": "CryptoFin",
                "status": "error",
                "message": (
                    "Risk assessment supports 7, 30 and 90-day periods."
                ),
            }), 400

        result = assess_cryptocurrency_risk(
            coin_id=payload.get("coin_id"),
            days=days,
        )

        return jsonify({
            "application": "CryptoFin",
            "status": "success",
            "risk_assessment": result,
        }), 200

    except (ValueError, TypeError):
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "The selected period must be a valid number.",
        }), 400

    except RiskAssessmentError as error:
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": str(error),
        }), 422

    except Exception:
        app.logger.exception("Unexpected risk assessment error")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": (
                "An unexpected error occurred during risk assessment."
            ),
        }), 500


@app.route("/api/risk/history", methods=["GET"])
def risk_assessment_history():
    coin_id = request.args.get("coin", "").strip()

    if not coin_id:
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Please provide a cryptocurrency ID.",
        }), 400

    try:
        limit = int(request.args.get("limit", "10"))

        if not 1 <= limit <= 50:
            return jsonify({
                "application": "CryptoFin",
                "status": "error",
                "message": "The limit must be between 1 and 50.",
            }), 400

        history = get_risk_assessment_history(
            coin_id=coin_id,
            limit=limit,
        )

        return jsonify({
            "application": "CryptoFin",
            "status": "success",
            "count": len(history),
            "history": history,
        }), 200

    except (ValueError, TypeError):
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "The history limit must be a valid number.",
        }), 400

    except RiskAssessmentError as error:
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": str(error),
        }), 422

    except Exception:
        app.logger.exception("Unexpected risk history error")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": (
                "An unexpected error occurred while retrieving risk history."
            ),
        }), 500


@app.route("/api/forecast/predict", methods=["POST"])
def forecast_predict():
    payload = request.get_json(silent=True)

    if not isinstance(payload, dict):
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "A valid JSON request body is required.",
        }), 400

    try:
        result = generate_forecast(
            coin_id=payload.get("coin_id"),
            horizon=payload.get("horizon", "1d"),
        )

        return jsonify({
            "application": "CryptoFin",
            "forecast": result,
        }), 200

    except ForecastError as error:
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": str(error),
        }), 422

    except (SQLAlchemyError, MarketHistoryError):
        app.logger.exception("Forecast data or database operation failed")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Unable to complete or save the forecast.",
        }), 500

    except Exception:
        app.logger.exception("Unexpected forecasting error")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "An unexpected forecasting error occurred.",
        }), 500


@app.route("/api/forecast/history", methods=["GET"])
def forecast_history():
    coin_id = request.args.get("coin", "").strip()

    if not coin_id:
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Please provide a cryptocurrency ID.",
        }), 400

    try:
        limit = int(request.args.get("limit", "10"))

        if not 1 <= limit <= 50:
            return jsonify({
                "application": "CryptoFin",
                "status": "error",
                "message": "The limit must be between 1 and 50.",
            }), 400

        history = get_forecast_history(coin_id, limit)

        return jsonify({
            "application": "CryptoFin",
            "status": "success",
            "count": len(history),
            "history": history,
        }), 200

    except (ValueError, TypeError):
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "The history limit must be a valid number.",
        }), 400

    except (ForecastError, SQLAlchemyError) as error:
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": str(error),
        }), 422

    except Exception:
        app.logger.exception("Unexpected forecast history error")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Unable to retrieve forecast history.",
        }), 500


# ---------------------------------------------------------
# FRAUD DETECTION MODULE
# ---------------------------------------------------------

@app.route("/api/fraud/analyze", methods=["POST"])
def fraud_analyze():
    if "file" not in request.files:
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Please upload a CSV file using the file field.",
        }), 400

    uploaded_file = request.files["file"]

    if not uploaded_file or not uploaded_file.filename:
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "No file was selected.",
        }), 400

    filename = secure_filename(uploaded_file.filename)

    if not filename or not filename.lower().endswith(".csv"):
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Only CSV files are supported.",
        }), 400

    try:
        dataframe = pd.read_csv(
            uploaded_file,
            encoding="utf-8-sig",
            on_bad_lines="error",
            low_memory=True,
        )

        analysis_type = request.form.get(
            "analysis_type", "unsupervised"
        ).strip().lower()

        target_column = request.form.get(
            "target_column", ""
        ).strip() or None

        model_name = request.form.get(
            "model_name", "random_forest"
        ).strip().lower()

        contamination = request.form.get(
            "contamination", "0.05"
        )

        result = analyze_fraud_dataset(
            dataframe=dataframe,
            analysis_type=analysis_type,
            target_column=target_column,
            model_name=model_name,
            contamination=contamination,
        )

        database_result = save_fraud_analysis(
            result=result,
            dataset_name=filename,
            user_id=None,
        )

        return jsonify({
            "application": "CryptoFin",
            "status": "success",
            "message": "Fraud analysis completed and saved.",
            "analysis_id": database_result["analysis_id"],
            "analysis": result,
        }), 200

    except (pd.errors.ParserError, UnicodeDecodeError):
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Unable to read the CSV. Check its encoding and format.",
        }), 400

    except FraudDetectionError as error:
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": str(error),
        }), 422

    except FraudRepositoryError:
        app.logger.exception("Fraud analysis database save failed")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Analysis completed, but saving its history failed.",
        }), 500

    except Exception:
        app.logger.exception("Unexpected fraud analysis error")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "An unexpected fraud analysis error occurred.",
        }), 500


@app.route("/api/fraud/history", methods=["GET"])
def fraud_history():
    try:
        limit = int(request.args.get("limit", "10"))

        if not 1 <= limit <= 50:
            return jsonify({
                "application": "CryptoFin",
                "status": "error",
                "message": "The limit must be between 1 and 50.",
            }), 400

        history = get_fraud_analysis_history(limit)

        return jsonify({
            "application": "CryptoFin",
            "status": "success",
            "count": len(history),
            "history": history,
        }), 200

    except (ValueError, TypeError):
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "The history limit must be a valid number.",
        }), 400

    except FraudRepositoryError:
        app.logger.exception("Fraud history retrieval failed")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Unable to retrieve fraud analysis history.",
        }), 500


@app.route("/api/fraud/report/<int:analysis_id>", methods=["GET"])
def fraud_report(analysis_id):
    try:
        record = get_fraud_analysis_by_id(analysis_id)

        if record is None:
            return jsonify({
                "application": "CryptoFin",
                "status": "error",
                "message": "Fraud analysis report was not found.",
            }), 404

        pdf_bytes = generate_fraud_pdf(
            analysis=record["analysis_summary"],
            dataset_name=record["dataset_name"],
        )

        filename = f"cryptofin_fraud_report_{analysis_id}.pdf"

        return send_file(
            BytesIO(pdf_bytes),
            mimetype="application/pdf",
            as_attachment=True,
            download_name=filename,
        )

    except FraudRepositoryError:
        app.logger.exception("Fraud report database retrieval failed")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Unable to retrieve the requested report.",
        }), 500

    except FraudReportError:
        app.logger.exception("Fraud PDF generation failed")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "Unable to generate the PDF report.",
        }), 500

    except Exception:
        app.logger.exception("Unexpected fraud report error")
        return jsonify({
            "application": "CryptoFin",
            "status": "error",
            "message": "An unexpected report error occurred.",
        }), 500


if __name__ == "__main__":
    app.run(
        host="127.0.0.1",
        port=5000,
        debug=True,
    )