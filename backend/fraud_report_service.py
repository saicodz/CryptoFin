
import io
import json
from datetime import datetime, timezone

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    PageBreak,
)


class FraudReportError(Exception):
    """Raised when a fraud analysis PDF cannot be generated."""


def _format_number(value, digits=4):
    if value is None:
        return "Not available"

    try:
        return f"{float(value):,.{digits}f}"
    except (ValueError, TypeError):
        return str(value)


def _make_table(rows, widths=None):
    table = Table(
        rows,
        colWidths=widths,
        repeatRows=1,
    )

    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#172554")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
        ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#F8FAFC")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
    ]))

    return table


def generate_fraud_pdf(analysis, dataset_name=None):
    if not isinstance(analysis, dict):
        raise FraudReportError("Invalid analysis data.")

    try:
        buffer = io.BytesIO()

        document = SimpleDocTemplate(
            buffer,
            pagesize=A4,
            rightMargin=18 * mm,
            leftMargin=18 * mm,
            topMargin=18 * mm,
            bottomMargin=18 * mm,
            title="CryptoFin Fraud Detection Report",
            author="CryptoFin",
        )

        styles = getSampleStyleSheet()

        title_style = ParagraphStyle(
            "CryptoFinTitle",
            parent=styles["Title"],
            fontName="Helvetica-Bold",
            fontSize=21,
            leading=27,
            alignment=TA_CENTER,
            textColor=colors.HexColor("#172554"),
            spaceAfter=8,
        )

        subtitle_style = ParagraphStyle(
            "CryptoFinSubtitle",
            parent=styles["Normal"],
            fontSize=9,
            alignment=TA_CENTER,
            textColor=colors.HexColor("#64748B"),
            spaceAfter=18,
        )

        section_style = ParagraphStyle(
            "CryptoFinSection",
            parent=styles["Heading2"],
            fontSize=12,
            leading=16,
            textColor=colors.HexColor("#1E3A8A"),
            spaceBefore=15,
            spaceAfter=8,
        )

        body_style = ParagraphStyle(
            "CryptoFinBody",
            parent=styles["BodyText"],
            fontSize=9,
            leading=14,
            spaceAfter=7,
        )

        story = []

        generated_at = datetime.now(timezone.utc).strftime(
            "%d %B %Y, %H:%M UTC"
        )

        story.append(Paragraph("CryptoFin", title_style))
        story.append(
            Paragraph(
                "AI-Powered Cryptocurrency Fraud and Anomaly Analysis",
                subtitle_style,
            )
        )

        story.append(Paragraph("Analysis Information", section_style))

        information = [
            ["Field", "Value"],
            ["Dataset", str(dataset_name or "Uploaded dataset")],
            ["Analysis Type", str(analysis.get("analysis_type", "Unknown"))],
            ["Model", str(analysis.get("model", "Unknown"))],
            ["Total Records", str(analysis.get("total_records", 0))],
            ["Flagged Records", str(analysis.get("flagged_records", 0))],
            ["Generated At", generated_at],
        ]

        story.append(_make_table(information))
        story.append(Spacer(1, 8))

        story.append(Paragraph("Analysis Results", section_style))

        if analysis.get("analysis_type") == "supervised_classification":
            metrics = analysis.get("metrics", {})

            metric_rows = [
                ["Metric", "Value"],
                ["Accuracy", _format_number(metrics.get("accuracy"))],
                [
                    "Macro Precision",
                    _format_number(metrics.get("precision_macro")),
                ],
                [
                    "Macro Recall",
                    _format_number(metrics.get("recall_macro")),
                ],
                [
                    "Macro F1-score",
                    _format_number(metrics.get("f1_macro")),
                ],
                ["ROC-AUC", _format_number(metrics.get("roc_auc"))],
            ]

            story.append(_make_table(metric_rows))

            story.append(
                Paragraph("Confusion Matrix", section_style)
            )

            labels = metrics.get("labels", [])
            matrix = metrics.get("confusion_matrix", [])

            if labels and matrix:
                matrix_rows = [
                    ["Actual / Predicted"] + [str(label) for label in labels]
                ]

                for label, values in zip(labels, matrix):
                    matrix_rows.append(
                        [str(label)] + [str(value) for value in values]
                    )

                story.append(_make_table(matrix_rows))
            else:
                story.append(
                    Paragraph(
                        "Confusion matrix is unavailable.",
                        body_style,
                    )
                )

        else:
            anomaly_rows = [
                ["Metric", "Value"],
                [
                    "Normal Records",
                    str(analysis.get("normal_records", "Not available")),
                ],
                [
                    "Anomaly Percentage",
                    _format_number(
                        analysis.get("anomaly_percentage"),
                        2,
                    ) + "%",
                ],
                [
                    "Contamination Setting",
                    _format_number(analysis.get("contamination"), 3),
                ],
            ]

            story.append(_make_table(anomaly_rows))

        story.append(
            Paragraph("Interpretation and Limitations", section_style)
        )

        interpretation = analysis.get(
            "interpretation",
            "Results require independent review.",
        )

        story.append(
            Paragraph(str(interpretation), body_style)
        )

        story.append(
            Paragraph(
                "Important: This report is generated for academic "
                "research and analytical purposes. Model predictions "
                "and anomaly flags do not establish that a transaction "
                "is fraudulent. Results depend on dataset quality, "
                "feature selection, preprocessing and model limitations. "
                "This report is not financial, legal or investigative advice.",
                body_style,
            )
        )

        story.append(Spacer(1, 15))

        story.append(
            Paragraph(
                "CryptoFin | Making cryptocurrency safer, smarter "
                "and more understandable through artificial intelligence "
                "and financial data analytics.",
                subtitle_style,
            )
        )

        document.build(story)

        pdf_bytes = buffer.getvalue()
        buffer.close()

        if not pdf_bytes.startswith(b"%PDF"):
            raise FraudReportError("The generated report is invalid.")

        return pdf_bytes

    except FraudReportError:
        raise

    except Exception as error:
        raise FraudReportError(
            "Unable to generate the fraud detection PDF report."
        ) from error
