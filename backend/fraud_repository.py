
import json

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from database import engine


class FraudRepositoryError(Exception):
    """Raised when fraud analysis data cannot be stored or retrieved."""


def save_fraud_analysis(result, dataset_name=None, user_id=None):
    if not isinstance(result, dict):
        raise FraudRepositoryError("Invalid fraud analysis result.")

    try:
        summary = json.dumps(
            result,
            ensure_ascii=False,
            allow_nan=False,
        )

        statement = text("""
            INSERT INTO fraud_analyses (
                user_id,
                dataset_name,
                model_name,
                total_records,
                flagged_records,
                analysis_summary
            )
            VALUES (
                :user_id,
                :dataset_name,
                :model_name,
                :total_records,
                :flagged_records,
                :analysis_summary
            )
        """)

        with engine.begin() as connection:
            inserted = connection.execute(
                statement,
                {
                    "user_id": user_id,
                    "dataset_name": dataset_name,
                    "model_name": result.get("model", "unknown"),
                    "total_records": int(result.get("total_records", 0)),
                    "flagged_records": int(result.get("flagged_records", 0)),
                    "analysis_summary": summary,
                },
            )

            analysis_id = inserted.lastrowid

        return {
            "analysis_id": int(analysis_id),
            "status": "saved",
        }

    except (SQLAlchemyError, TypeError, ValueError) as error:
        raise FraudRepositoryError(
            "Unable to save the fraud analysis."
        ) from error


def _decode_summary(value):
    if isinstance(value, dict):
        return value

    if isinstance(value, str):
        try:
            decoded = json.loads(value)
            return decoded if isinstance(decoded, dict) else {}
        except json.JSONDecodeError:
            return {}

    return {}


def _format_record(row):
    return {
        "analysis_id": int(row["analysis_id"]),
        "dataset_name": row["dataset_name"],
        "model_name": row["model_name"],
        "total_records": int(row["total_records"] or 0),
        "flagged_records": int(row["flagged_records"] or 0),
        "analysis_summary": _decode_summary(row["analysis_summary"]),
        "analyzed_at": (
            row["analyzed_at"].isoformat()
            if row["analyzed_at"] else None
        ),
    }


def get_fraud_analysis_history(limit=10):
    try:
        limit = int(limit)

        if not 1 <= limit <= 50:
            raise FraudRepositoryError(
                "History limit must be between 1 and 50."
            )

        statement = text("""
            SELECT
                analysis_id,
                dataset_name,
                model_name,
                total_records,
                flagged_records,
                analysis_summary,
                analyzed_at
            FROM fraud_analyses
            ORDER BY analyzed_at DESC, analysis_id DESC
            LIMIT :limit
        """)

        with engine.connect() as connection:
            rows = connection.execute(
                statement,
                {"limit": limit},
            ).mappings().all()

        return [_format_record(row) for row in rows]

    except FraudRepositoryError:
        raise

    except SQLAlchemyError as error:
        raise FraudRepositoryError(
            "Unable to retrieve fraud analysis history."
        ) from error


def get_fraud_analysis_by_id(analysis_id):
    try:
        analysis_id = int(analysis_id)

        if analysis_id < 1:
            raise FraudRepositoryError("Invalid analysis ID.")

        statement = text("""
            SELECT
                analysis_id,
                dataset_name,
                model_name,
                total_records,
                flagged_records,
                analysis_summary,
                analyzed_at
            FROM fraud_analyses
            WHERE analysis_id = :analysis_id
            LIMIT 1
        """)

        with engine.connect() as connection:
            row = connection.execute(
                statement,
                {"analysis_id": analysis_id},
            ).mappings().first()

        if row is None:
            return None

        return _format_record(row)

    except FraudRepositoryError:
        raise

    except SQLAlchemyError as error:
        raise FraudRepositoryError(
            "Unable to retrieve the requested fraud analysis."
        ) from error
