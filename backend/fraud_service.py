
import re
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from sklearn.compose import ColumnTransformer
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler


MAX_ROWS = 100_000
MAX_COLUMNS = 100
MAX_FEATURES = 50
MIN_ROWS = 20
MAX_PREVIEW_ROWS = 20
MIN_CONTAMINATION = 0.01
MAX_CONTAMINATION = 0.30


class FraudDetectionError(Exception):
    """Raised when a fraud detection request cannot be processed."""


def _safe_column_name(value):
    return re.sub(r"[^a-zA-Z0-9_]+", "_", str(value)).strip("_")


def _prepare_dataframe(dataframe):
    if not isinstance(dataframe, pd.DataFrame):
        raise FraudDetectionError("A valid CSV dataset is required.")

    if dataframe.empty:
        raise FraudDetectionError("The uploaded dataset is empty.")

    if len(dataframe) > MAX_ROWS:
        raise FraudDetectionError(
            f"Datasets cannot exceed {MAX_ROWS:,} rows."
        )

    if len(dataframe.columns) > MAX_COLUMNS:
        raise FraudDetectionError(
            f"Datasets cannot exceed {MAX_COLUMNS} columns."
        )

    dataframe = dataframe.copy()
    dataframe.columns = [
        _safe_column_name(column) for column in dataframe.columns
    ]

    if any(not column for column in dataframe.columns):
        raise FraudDetectionError(
            "The dataset contains an invalid column name."
        )

    if len(set(dataframe.columns)) != len(dataframe.columns):
        raise FraudDetectionError(
            "Column names must be unique after normalization."
        )

    dataframe.replace([np.inf, -np.inf], np.nan, inplace=True)
    dataframe.dropna(axis=1, how="all", inplace=True)

    if dataframe.empty or len(dataframe.columns) == 0:
        raise FraudDetectionError(
            "No usable data was found in the dataset."
        )

    if len(dataframe) < MIN_ROWS:
        raise FraudDetectionError(
            f"At least {MIN_ROWS} transaction records are required."
        )

    return dataframe


def _make_preprocessor(dataframe):
    numeric_columns = dataframe.select_dtypes(
        include=["number", "bool"]
    ).columns.tolist()

    categorical_columns = [
        column for column in dataframe.columns
        if column not in numeric_columns
    ]

    transformers = []

    if numeric_columns:
        numeric_pipeline = Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ])

        transformers.append(
            ("numeric", numeric_pipeline, numeric_columns)
        )

    if categorical_columns:
        categorical_pipeline = Pipeline([
            ("imputer", SimpleImputer(strategy="most_frequent")),
            (
                "encoder",
                OneHotEncoder(
                    handle_unknown="ignore",
                    max_categories=50,
                ),
            ),
        ])

        transformers.append(
            ("categorical", categorical_pipeline, categorical_columns)
        )

    if not transformers:
        raise FraudDetectionError(
            "The dataset does not contain usable feature columns."
        )

    return ColumnTransformer(
        transformers=transformers,
        remainder="drop",
    )


def _json_safe(value):
    if isinstance(value, dict):
        return {
            str(key): _json_safe(item)
            for key, item in value.items()
        }

    if isinstance(value, (list, tuple)):
        return [_json_safe(item) for item in value]

    if isinstance(value, np.integer):
        return int(value)

    if isinstance(value, np.floating):
        return float(value) if np.isfinite(value) else None

    if isinstance(value, np.bool_):
        return bool(value)

    if isinstance(value, np.ndarray):
        return [_json_safe(item) for item in value.tolist()]

    if isinstance(value, float) and not np.isfinite(value):
        return None

    return value


def _classification_metrics(y_true, predictions, probabilities=None):
    labels = sorted(
        pd.Series(y_true).astype(str).unique().tolist()
    )

    matrix = confusion_matrix(
        y_true.astype(str),
        predictions.astype(str),
        labels=labels,
    )

    metrics = {
        "accuracy": float(accuracy_score(y_true, predictions)),
        "precision_macro": float(
            precision_score(
                y_true,
                predictions,
                average="macro",
                zero_division=0,
            )
        ),
        "recall_macro": float(
            recall_score(
                y_true,
                predictions,
                average="macro",
                zero_division=0,
            )
        ),
        "f1_macro": float(
            f1_score(
                y_true,
                predictions,
                average="macro",
                zero_division=0,
            )
        ),
        "labels": labels,
        "confusion_matrix": matrix.tolist(),
    }

    if probabilities is not None and len(labels) == 2:
        try:
            metrics["roc_auc"] = float(
                roc_auc_score(
                    y_true.astype(str) == labels[1],
                    probabilities[:, 1],
                )
            )
        except (ValueError, IndexError):
            metrics["roc_auc"] = None
    else:
        metrics["roc_auc"] = None

    return metrics


def _balanced_sample_weights(target):
    """
    Calculate balanced weights using the original target labels.
    This avoids RandomForestClassifier's internal class_weight handling.
    """
    values = np.asarray(target)
    classes, counts = np.unique(values, return_counts=True)

    if len(classes) < 2:
        raise FraudDetectionError(
            "Training data must contain at least two target classes."
        )

    total = len(values)
    class_count = len(classes)

    weights_by_class = {
        label: total / (class_count * count)
        for label, count in zip(classes, counts)
    }

    return np.asarray(
        [weights_by_class[label] for label in values],
        dtype=float,
    )


def analyze_labelled_dataset(dataframe, target_column, model_name):
    if target_column not in dataframe.columns:
        raise FraudDetectionError(
            "The selected target column does not exist in the dataset."
        )

    if model_name not in {
        "random_forest",
        "logistic_regression",
    }:
        raise FraudDetectionError("Unsupported supervised model.")

    data = dataframe.dropna(subset=[target_column]).copy()

    if len(data) < MIN_ROWS:
        raise FraudDetectionError(
            "Not enough labelled records are available."
        )

    y = data[target_column].astype(str)
    X = data.drop(columns=[target_column])

    if X.empty:
        raise FraudDetectionError(
            "At least one feature column is required."
        )

    if len(X.columns) > MAX_FEATURES:
        raise FraudDetectionError(
            f"Select no more than {MAX_FEATURES} feature columns."
        )

    class_counts = y.value_counts()

    if len(class_counts) < 2:
        raise FraudDetectionError(
            "The target column must contain at least two classes."
        )

    if class_counts.min() < 2:
        raise FraudDetectionError(
            "Each target class must contain at least two records."
        )

    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.25,
        random_state=42,
        stratify=y,
    )

    if model_name == "random_forest":
        classifier = RandomForestClassifier(
            n_estimators=200,
            class_weight=None,
            random_state=42,
            n_jobs=1,
        )
    else:
        classifier = LogisticRegression(
            class_weight="balanced",
            max_iter=1000,
            random_state=42,
        )

    pipeline = Pipeline([
        ("preprocessor", _make_preprocessor(X)),
        ("classifier", classifier),
    ])

    try:
        if model_name == "random_forest":
            sample_weights = _balanced_sample_weights(y_train)

            pipeline.fit(
                X_train,
                y_train,
                classifier__sample_weight=sample_weights,
            )
        else:
            pipeline.fit(X_train, y_train)

        predictions = pipeline.predict(X_test)

        probabilities = None
        if hasattr(pipeline, "predict_proba"):
            probabilities = pipeline.predict_proba(X_test)

    except Exception as error:
        print(
            f"[CryptoFin] {model_name} classification failed: "
            f"{type(error).__name__}: {error}"
        )

        raise FraudDetectionError(
            "The selected model could not process this dataset. "
            "Check the feature and target columns."
        ) from error

    metrics = _classification_metrics(
        y_test,
        predictions,
        probabilities,
    )

    flagged_class = None
    flagged_records = 0

    if len(class_counts) == 2:
        flagged_class = str(class_counts.idxmin())
        flagged_records = int(
            np.sum(predictions == flagged_class)
        )

    preview = [
        {
            "actual": str(actual),
            "predicted": str(predicted),
        }
        for actual, predicted in zip(
            y_test.head(MAX_PREVIEW_ROWS),
            predictions[:MAX_PREVIEW_ROWS],
        )
    ]

    return {
        "analysis_type": "supervised_classification",
        "model": model_name,
        "target_column": target_column,
        "total_records": int(len(data)),
        "training_records": int(len(X_train)),
        "testing_records": int(len(X_test)),
        "flagged_records": flagged_records,
        "possible_positive_class": flagged_class,
        "class_distribution": class_counts.to_dict(),
        "metrics": metrics,
        "predictions_preview": preview,
        "interpretation": (
            "Predictions are model classifications, not proof of fraud. "
            "The less frequent class is treated as the possible positive "
            "class for the flagged-record count."
        ),
    }


def analyze_unlabelled_dataset(dataframe, contamination=0.05):
    try:
        contamination = float(contamination)
    except (TypeError, ValueError) as error:
        raise FraudDetectionError(
            "Contamination must be a number between 0.01 and 0.30."
        ) from error

    if not np.isfinite(contamination):
        raise FraudDetectionError(
            "Contamination must be a finite number."
        )

    if not MIN_CONTAMINATION <= contamination <= MAX_CONTAMINATION:
        raise FraudDetectionError(
            "Contamination must be between 0.01 and 0.30."
        )

    if len(dataframe.columns) > MAX_FEATURES:
        raise FraudDetectionError(
            f"Select no more than {MAX_FEATURES} feature columns."
        )

    try:
        pipeline = Pipeline([
            ("preprocessor", _make_preprocessor(dataframe)),
            (
                "detector",
                IsolationForest(
                    n_estimators=200,
                    contamination=contamination,
                    random_state=42,
                    n_jobs=-1,
                ),
            ),
        ])

        predictions = pipeline.fit_predict(dataframe)
        scores = pipeline.decision_function(dataframe)

    except Exception as error:
        print(
            "[CryptoFin] Isolation Forest failed: "
            f"{type(error).__name__}: {error}"
        )

        raise FraudDetectionError(
            "Isolation Forest could not process this dataset."
        ) from error

    anomaly_mask = predictions == -1
    flagged_records = int(anomaly_mask.sum())
    total_records = len(dataframe)
    normal_records = total_records - flagged_records

    anomaly_percentage = (
        flagged_records / total_records * 100
    )

    anomaly_indices = np.flatnonzero(anomaly_mask)
    normal_indices = np.flatnonzero(~anomaly_mask)

    preview_indices = np.concatenate([
        anomaly_indices[:MAX_PREVIEW_ROWS],
        normal_indices[
            :max(0, MAX_PREVIEW_ROWS - len(anomaly_indices))
        ],
    ])

    preview_indices = np.sort(preview_indices)

    preview = []

    for index in preview_indices:
        preview.append({
            "record_number": int(index + 1),
            "classification": (
                "anomaly" if anomaly_mask[index] else "normal"
            ),
            "anomaly_score": float(scores[index]),
        })

    return {
        "analysis_type": "unsupervised_anomaly_detection",
        "model": "isolation_forest",
        "total_records": int(total_records),
        "flagged_records": flagged_records,
        "normal_records": int(normal_records),
        "contamination": contamination,
        "anomaly_percentage": float(anomaly_percentage),
        "predictions_preview": preview,
        "interpretation": (
            "Anomaly detection identifies unusual patterns. "
            "An anomaly is not necessarily fraudulent activity."
        ),
    }


def analyze_fraud_dataset(
    dataframe,
    analysis_type,
    target_column=None,
    model_name="random_forest",
    contamination=0.05,
):
    dataframe = _prepare_dataframe(dataframe)

    if analysis_type == "supervised":
        if not target_column:
            raise FraudDetectionError(
                "Select a target column for supervised classification."
            )

        result = analyze_labelled_dataset(
            dataframe,
            target_column,
            model_name,
        )

    elif analysis_type == "unsupervised":
        result = analyze_unlabelled_dataset(
            dataframe,
            contamination,
        )

    else:
        raise FraudDetectionError(
            "Analysis type must be supervised or unsupervised."
        )

    result["dataset_columns"] = dataframe.columns.tolist()
    result["created_at"] = datetime.now(
        timezone.utc
    ).isoformat()

    return _json_safe(result)
