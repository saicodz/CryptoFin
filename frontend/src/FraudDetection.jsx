import { useCallback, useEffect, useMemo, useState } from "react";
import API_ROOT from "./api";
import "./FraudDetection.css";

const API_BASE_URL = `${API_ROOT}/api`;
const MAX_FILE_SIZE = 10 * 1024 * 1024;

async function readApiResponse(response) {
  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    return response.json();
  }

  const text = await response.text();

  if (!response.ok) {
    throw new Error(text || `Server error (${response.status}).`);
  }

  throw new Error("The server returned an unexpected response.");
}

function formatNumber(value, digits = 2) {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    !Number.isFinite(Number(value))
  ) {
    return "—";
  }

  return Number(value).toLocaleString("en-IN", {
    maximumFractionDigits: digits,
  });
}

function formatPercent(value, digits = 2) {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    !Number.isFinite(Number(value))
  ) {
    return "—";
  }

  return `${(Number(value) * 100).toFixed(digits)}%`;
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleString();
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes)) return "—";

  if (bytes < 1024) return `${bytes} bytes`;

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function MetricCard({ label, value, helper }) {
  return (
    <div className="fraud-metric-card">
      <span className="fraud-metric-label">{label}</span>
      <strong className="fraud-metric-value">{value}</strong>
      {helper && <span className="fraud-metric-helper">{helper}</span>}
    </div>
  );
}

function ConfusionMatrix({ metrics }) {
  const labels = metrics?.labels || [];
  const matrix = metrics?.confusion_matrix || [];

  if (!labels.length || !matrix.length) return null;

  return (
    <div className="fraud-table-wrapper">
      <table className="fraud-table fraud-confusion-table">
        <thead>
          <tr>
            <th>Actual / Predicted</th>
            {labels.map((label, index) => (
              <th key={`${label}-${index}`}>{label}</th>
            ))}
          </tr>
        </thead>

        <tbody>
          {matrix.map((row, rowIndex) => (
            <tr key={`${labels[rowIndex]}-${rowIndex}`}>
              <th>{labels[rowIndex]}</th>

              {row.map((value, columnIndex) => (
                <td key={`${rowIndex}-${columnIndex}`}>
                  {formatNumber(value, 0)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AnalysisPreview({ analysis }) {
  const preview = analysis?.predictions_preview || [];

  if (!preview.length) return null;

  const supervised =
    analysis.analysis_type === "supervised_classification";

  return (
    <section className="fraud-panel">
      <div className="fraud-panel-heading">
        <div>
          <h3>Prediction preview</h3>
          <p>
            Showing up to {preview.length} records from the analysis preview.
          </p>
        </div>
      </div>

      <div className="fraud-table-wrapper">
        <table className="fraud-table">
          <thead>
            {supervised ? (
              <tr>
                <th>#</th>
                <th>Actual class</th>
                <th>Predicted class</th>
                <th>Result</th>
              </tr>
            ) : (
              <tr>
                <th>Record</th>
                <th>Classification</th>
                <th>Anomaly score</th>
              </tr>
            )}
          </thead>

          <tbody>
            {preview.map((record, index) =>
              supervised ? (
                <tr key={index}>
                  <td>{index + 1}</td>
                  <td>{String(record.actual ?? "—")}</td>
                  <td>{String(record.predicted ?? "—")}</td>
                  <td>
                    <span
                      className={`fraud-status-pill ${
                        record.actual === record.predicted
                          ? "fraud-status-normal"
                          : "fraud-status-anomaly"
                      }`}
                    >
                      {record.actual === record.predicted
                        ? "Correct"
                        : "Mismatch"}
                    </span>
                  </td>
                </tr>
              ) : (
                <tr key={record.record_number ?? index}>
                  <td>{record.record_number ?? index + 1}</td>
                  <td>
                    <span
                      className={`fraud-status-pill ${
                        record.classification === "anomaly"
                          ? "fraud-status-anomaly"
                          : "fraud-status-normal"
                      }`}
                    >
                      {record.classification || "Unknown"}
                    </span>
                  </td>
                  <td>{formatNumber(record.anomaly_score, 6)}</td>
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function AnalysisResults({ result, analysisId, onDownload, isDownloading }) {
  const analysis = result?.analysis;

  if (!analysis) return null;

  const supervised =
    analysis.analysis_type === "supervised_classification";

  const metrics = analysis.metrics || {};

  return (
    <div className="fraud-results">
      <section className="fraud-panel">
        <div className="fraud-result-header">
          <div>
            <span className="fraud-section-eyebrow">ANALYSIS COMPLETED</span>
            <h3>Fraud analysis results</h3>
            <p>
              Analysis #{analysisId} · {analysis.model}
            </p>
          </div>

          <button
            className="fraud-button fraud-button-secondary"
            type="button"
            onClick={onDownload}
            disabled={isDownloading}
          >
            {isDownloading ? "Preparing PDF…" : "Download PDF"}
          </button>
        </div>

        <div className="fraud-metrics-grid">
          <MetricCard
            label="Total records"
            value={formatNumber(analysis.total_records, 0)}
          />

          <MetricCard
            label="Flagged records"
            value={formatNumber(analysis.flagged_records, 0)}
            helper="Model-identified records"
          />

          {supervised ? (
            <>
              <MetricCard
                label="Accuracy"
                value={formatPercent(metrics.accuracy)}
              />

              <MetricCard
                label="F1 score"
                value={formatPercent(metrics.f1_macro)}
                helper="Macro average"
              />
            </>
          ) : (
            <>
              <MetricCard
                label="Normal records"
                value={formatNumber(analysis.normal_records, 0)}
              />

              <MetricCard
                label="Anomaly percentage"
                value={`${formatNumber(
                  analysis.anomaly_percentage
                )}%`}
              />
            </>
          )}
        </div>

        <div className="fraud-result-details">
          <div>
            <span>Analysis type</span>
            <strong>
              {supervised
                ? "Supervised classification"
                : "Unsupervised anomaly detection"}
            </strong>
          </div>

          <div>
            <span>Model</span>
            <strong>{analysis.model}</strong>
          </div>

          {supervised && (
            <>
              <div>
                <span>Target column</span>
                <strong>{analysis.target_column || "—"}</strong>
              </div>

              <div>
                <span>Training records</span>
                <strong>
                  {formatNumber(analysis.training_records, 0)}
                </strong>
              </div>

              <div>
                <span>Testing records</span>
                <strong>
                  {formatNumber(analysis.testing_records, 0)}
                </strong>
              </div>

              <div>
                <span>ROC-AUC</span>
                <strong>
                  {metrics.roc_auc === null ||
                  metrics.roc_auc === undefined
                    ? "Not available"
                    : formatNumber(metrics.roc_auc, 4)}
                </strong>
              </div>
            </>
          )}

          {!supervised && (
            <div>
              <span>Contamination setting</span>
              <strong>{formatPercent(analysis.contamination)}</strong>
            </div>
          )}
        </div>
      </section>

      {supervised && (
        <section className="fraud-panel">
          <div className="fraud-panel-heading">
            <div>
              <h3>Classification performance</h3>
              <p>Evaluation on the held-out test dataset.</p>
            </div>
          </div>

          <div className="fraud-metrics-grid">
            <MetricCard
              label="Precision (macro)"
              value={formatPercent(metrics.precision_macro)}
            />

            <MetricCard
              label="Recall (macro)"
              value={formatPercent(metrics.recall_macro)}
            />

            <MetricCard
              label="F1 score (macro)"
              value={formatPercent(metrics.f1_macro)}
            />

            <MetricCard
              label="ROC-AUC"
              value={
                metrics.roc_auc === null ||
                metrics.roc_auc === undefined
                  ? "N/A"
                  : formatNumber(metrics.roc_auc, 4)
              }
            />
          </div>

          <h4 className="fraud-subheading">Confusion matrix</h4>

          <ConfusionMatrix metrics={metrics} />

          {analysis.possible_positive_class !== null &&
            analysis.possible_positive_class !== undefined && (
              <p className="fraud-inline-note">
                Possible positive class:{" "}
                <strong>{analysis.possible_positive_class}</strong>
              </p>
            )}
        </section>
      )}

      {!supervised && (
        <section className="fraud-panel">
          <div className="fraud-panel-heading">
            <div>
              <h3>Anomaly detection summary</h3>
              <p>Isolation Forest results for the uploaded dataset.</p>
            </div>
          </div>

          <div className="fraud-progress-track">
            <div
              className="fraud-progress-fill"
              style={{
                width: `${Math.min(
                  100,
                  Math.max(
                    0,
                    Number(analysis.anomaly_percentage) || 0
                  )
                )}%`,
              }}
            />
          </div>

          <div className="fraud-progress-labels">
            <span>
              Flagged records:{" "}
              <strong>{formatNumber(analysis.flagged_records, 0)}</strong>
            </span>

            <span>
              Anomaly rate:{" "}
              <strong>{formatNumber(analysis.anomaly_percentage)}%</strong>
            </span>
          </div>
        </section>
      )}

      <AnalysisPreview analysis={analysis} />

      <section className="fraud-interpretation">
        <strong>Interpretation and limitation</strong>

        <p>
          {analysis.interpretation ||
            "Review the model results carefully before drawing conclusions."}
        </p>

        <p>
          A model flag is an indication for further review. It is not proof
          that a transaction is fraudulent.
        </p>
      </section>
    </div>
  );
}

function HistorySection({
  history,
  loading,
  error,
  onDownload,
  onRefresh,
  isDownloading,
}) {
  return (
    <section className="fraud-panel">
      <div className="fraud-panel-heading">
        <div>
          <h3>Previous analyses</h3>
          <p>Your latest saved fraud analysis records.</p>
        </div>

        <button
          className="fraud-button fraud-button-secondary"
          type="button"
          onClick={onRefresh}
          disabled={loading}
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {loading && (
        <p className="fraud-muted">Loading analysis history…</p>
      )}

      {error && (
        <p className="fraud-message fraud-message-error" role="alert">
          {error}
        </p>
      )}

      {!loading && !error && history.length === 0 && (
        <div className="fraud-empty-state">
          <span className="fraud-empty-icon">▤</span>
          <strong>No saved analyses yet</strong>
          <p>Completed analyses will appear here.</p>
        </div>
      )}

      {!loading && history.length > 0 && (
        <div className="fraud-table-wrapper">
          <table className="fraud-table">
            <thead>
              <tr>
                <th>Dataset</th>
                <th>Model</th>
                <th>Records</th>
                <th>Flagged</th>
                <th>Analyzed at</th>
                <th>Report</th>
              </tr>
            </thead>

            <tbody>
              {history.map((item) => (
                <tr key={item.analysis_id}>
                  <td>{item.dataset_name || "Dataset"}</td>
                  <td>{item.model_name || "—"}</td>
                  <td>{formatNumber(item.total_records, 0)}</td>
                  <td>{formatNumber(item.flagged_records, 0)}</td>
                  <td>{formatDate(item.analyzed_at)}</td>
                  <td>
                    <button
                      className="fraud-text-button"
                      type="button"
                      onClick={() => onDownload(item.analysis_id)}
                      disabled={isDownloading}
                    >
                      PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function FraudDetection() {
  const [analysisType, setAnalysisType] = useState("unsupervised");
  const [modelName, setModelName] = useState("random_forest");
  const [targetColumn, setTargetColumn] = useState("");
  const [contamination, setContamination] = useState("0.05");

  const [selectedFile, setSelectedFile] = useState(null);
  const [result, setResult] = useState(null);
  const [analysisId, setAnalysisId] = useState(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  const [error, setError] = useState("");
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");

  const isSupervised = analysisType === "supervised";

  const acceptedFileName = useMemo(
    () => selectedFile?.name || "No CSV file selected",
    [selectedFile]
  );

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError("");

    try {
      const response = await fetch(
        `${API_BASE_URL}/fraud/history?limit=10`
      );

      const data = await readApiResponse(response);

      if (!response.ok || data.status !== "success") {
        throw new Error(
          data.message || "Unable to load analysis history."
        );
      }

      setHistory(Array.isArray(data.history) ? data.history : []);
    } catch (requestError) {
      setHistoryError(
        requestError.message ||
          "Unable to connect to the CryptoFin backend."
      );
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  function handleFileChange(event) {
    const file = event.target.files?.[0];

    setError("");
    setResult(null);
    setAnalysisId(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (!file.name.toLowerCase().endsWith(".csv")) {
      setSelectedFile(null);
      setError("Please select a CSV file.");
      event.target.value = "";
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setSelectedFile(null);
      setError("The CSV file must not exceed 10 MB.");
      event.target.value = "";
      return;
    }

    if (file.size === 0) {
      setSelectedFile(null);
      setError("The selected file is empty.");
      event.target.value = "";
      return;
    }

    setSelectedFile(file);
  }

  function handleAnalysisTypeChange(value) {
    setAnalysisType(value);
    setError("");
    setResult(null);
    setAnalysisId(null);
  }

  async function handleAnalyze(event) {
    event.preventDefault();

    setError("");
    setResult(null);
    setAnalysisId(null);

    if (!selectedFile) {
      setError("Please select a CSV dataset before starting analysis.");
      return;
    }

    if (isSupervised && !targetColumn.trim()) {
      setError(
        "Enter the target column name for supervised classification."
      );
      return;
    }

    const formData = new FormData();

    formData.append("file", selectedFile);
    formData.append("analysis_type", analysisType);
    formData.append(
      "model_name",
      isSupervised ? modelName : "isolation_forest"
    );
    formData.append(
      "target_column",
      isSupervised ? targetColumn.trim() : ""
    );
    formData.append("contamination", contamination);

    setIsAnalyzing(true);

    try {
      const response = await fetch(`${API_BASE_URL}/fraud/analyze`, {
        method: "POST",
        body: formData,
      });

      const data = await readApiResponse(response);

      if (!response.ok || data.status !== "success") {
        throw new Error(data.message || "Fraud analysis failed.");
      }

      if (!data.analysis || !data.analysis_id) {
        throw new Error(
          "The backend returned an incomplete analysis result."
        );
      }

      setResult(data);
      setAnalysisId(data.analysis_id);

      await loadHistory();
    } catch (requestError) {
      setError(
        requestError.message ||
          "Unable to complete the analysis. Check that the backend is running."
      );
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function downloadReport(id = analysisId) {
    if (!id || isDownloading) return;

    setIsDownloading(true);
    setError("");

    let objectUrl = null;

    try {
      const response = await fetch(
        `${API_BASE_URL}/fraud/report/${encodeURIComponent(id)}`
      );

      if (!response.ok) {
        const data = await readApiResponse(response);

        throw new Error(
          data.message || "Unable to download the PDF report."
        );
      }

      const blob = await response.blob();

      if (!blob.size) {
        throw new Error("The PDF report returned by the server is empty.");
      }

      objectUrl = URL.createObjectURL(blob);

      const anchor = document.createElement("a");

      anchor.href = objectUrl;
      anchor.download = `cryptofin_fraud_report_${id}.pdf`;

      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

    } catch (requestError) {
      setError(requestError.message || "PDF download failed.");
    } finally {
      if (objectUrl) {
        window.setTimeout(() => {
          URL.revokeObjectURL(objectUrl);
        }, 1000);
      }

      setIsDownloading(false);
    }
  }

  return (
    <section
      className="fraud-detection-section"
      id="fraud-detection"
    >
      <div className="fraud-page-header">
        <div>
          <span className="fraud-section-eyebrow">
            MACHINE LEARNING
          </span>

          <h2>Fraud Detection &amp; Anomaly Analysis</h2>

          <p>
            Analyze transaction datasets using supervised machine learning
            and unsupervised anomaly detection.
          </p>
        </div>

        <div className="fraud-header-tag">
          <span className="fraud-header-dot" />
          ML ANALYTICS
        </div>
      </div>

      <div className="fraud-info-banner">
        <strong>Dataset requirements</strong>

        <span>
          CSV format · Maximum 10 MB · At least 20 records · Up to 50 feature
          columns
        </span>
      </div>

      <div className="fraud-main-grid">
        <section className="fraud-panel fraud-upload-panel">
          <div className="fraud-panel-heading">
            <div>
              <h3>Configure analysis</h3>
              <p>Upload your transaction dataset and select a model.</p>
            </div>
          </div>

          <form onSubmit={handleAnalyze}>
            <div className="fraud-form-group">
              <label>Analysis method</label>

              <div className="fraud-mode-options">
                <button
                  type="button"
                  className={`fraud-mode-option ${
                    analysisType === "unsupervised" ? "active" : ""
                  }`}
                  onClick={() =>
                    handleAnalysisTypeChange("unsupervised")
                  }
                  aria-pressed={analysisType === "unsupervised"}
                >
                  <strong>Anomaly detection</strong>
                  <span>Find unusual patterns without labels</span>
                </button>

                <button
                  type="button"
                  className={`fraud-mode-option ${
                    analysisType === "supervised" ? "active" : ""
                  }`}
                  onClick={() =>
                    handleAnalysisTypeChange("supervised")
                  }
                  aria-pressed={analysisType === "supervised"}
                >
                  <strong>Classification</strong>
                  <span>Train and evaluate using labelled data</span>
                </button>
              </div>
            </div>

            <div className="fraud-form-group">
              <label htmlFor="fraud-csv-file">
                Transaction dataset
              </label>

              <div className="fraud-file-input">
                <input
                  id="fraud-csv-file"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  disabled={isAnalyzing}
                />

                <span className="fraud-file-name">
                  {acceptedFileName}
                </span>

                {selectedFile && (
                  <small>
                    File size: {formatFileSize(selectedFile.size)}
                  </small>
                )}
              </div>

              <small>
                Only CSV files are accepted. Maximum size: 10 MB.
              </small>
            </div>

            {isSupervised ? (
              <>
                <div className="fraud-form-group">
                  <label htmlFor="fraud-target-column">
                    Target column
                  </label>

                  <input
                    id="fraud-target-column"
                    type="text"
                    value={targetColumn}
                    onChange={(event) =>
                      setTargetColumn(event.target.value)
                    }
                    placeholder="Example: Class, is_fraud, label"
                    autoComplete="off"
                    disabled={isAnalyzing}
                  />

                  <small>
                    Enter the exact column name containing the class labels.
                    Column names are normalized by the backend.
                  </small>
                </div>

                <div className="fraud-form-group">
                  <label htmlFor="fraud-model">
                    Classification model
                  </label>

                  <select
                    id="fraud-model"
                    value={modelName}
                    onChange={(event) =>
                      setModelName(event.target.value)
                    }
                    disabled={isAnalyzing}
                  >
                    <option value="random_forest">
                      Random Forest
                    </option>

                    <option value="logistic_regression">
                      Logistic Regression
                    </option>
                  </select>
                </div>
              </>
            ) : (
              <div className="fraud-form-group">
                <label htmlFor="fraud-contamination">
                  Expected anomaly proportion
                </label>

                <select
                  id="fraud-contamination"
                  value={contamination}
                  onChange={(event) =>
                    setContamination(event.target.value)
                  }
                  disabled={isAnalyzing}
                >
                  <option value="0.01">1%</option>
                  <option value="0.02">2%</option>
                  <option value="0.05">5%</option>
                  <option value="0.10">10%</option>
                  <option value="0.15">15%</option>
                  <option value="0.20">20%</option>
                  <option value="0.25">25%</option>
                  <option value="0.30">30%</option>
                </select>

                <small>
                  Isolation Forest uses this setting to estimate the
                  expected proportion of anomalies. It is not a measured
                  fraud rate.
                </small>
              </div>
            )}

            {error && (
              <div
                className="fraud-message fraud-message-error"
                role="alert"
              >
                {error}
              </div>
            )}

            <button
              className="fraud-button fraud-button-primary fraud-submit-button"
              type="submit"
              disabled={isAnalyzing || isDownloading}
            >
              {isAnalyzing
                ? "Analyzing dataset…"
                : "Run fraud analysis"}
            </button>
          </form>
        </section>

        <section className="fraud-panel fraud-method-panel">
          <div className="fraud-panel-heading">
            <div>
              <h3>How the models work</h3>
              <p>Choose the approach that matches your dataset.</p>
            </div>
          </div>

          <div className="fraud-method-card">
            <span className="fraud-method-number">01</span>

            <div>
              <h4>Isolation Forest</h4>

              <p>
                Detects unusual records when a reliable fraud label is not
                available. Outputs normal or anomaly classifications and
                anomaly scores.
              </p>
            </div>
          </div>

          <div className="fraud-method-card">
            <span className="fraud-method-number">02</span>

            <div>
              <h4>Random Forest</h4>

              <p>
                Uses labelled examples to learn patterns and evaluate
                predictions on a held-out test split.
              </p>
            </div>
          </div>

          <div className="fraud-method-card">
            <span className="fraud-method-number">03</span>

            <div>
              <h4>Logistic Regression</h4>

              <p>
                Provides a classification baseline for labelled transaction
                data, with class balancing enabled.
              </p>
            </div>
          </div>

          <div className="fraud-method-note">
            <strong>Important:</strong> Supervised classification requires
            a labelled target column. Unsupervised detection does not
            establish whether an anomaly is fraudulent.
          </div>
        </section>
      </div>

      {result && (
        <AnalysisResults
          result={result}
          analysisId={analysisId}
          onDownload={() => downloadReport()}
          isDownloading={isDownloading}
        />
      )}

      <HistorySection
        history={history}
        loading={historyLoading}
        error={historyError}
        onDownload={downloadReport}
        onRefresh={loadHistory}
        isDownloading={isDownloading}
      />

      <div className="fraud-download-status" aria-live="polite">
        {isDownloading && "Preparing PDF report…"}
      </div>
    </section>
  );
}