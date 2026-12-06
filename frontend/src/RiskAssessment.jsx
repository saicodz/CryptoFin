import { useCallback, useEffect, useMemo, useState } from "react";
import API_BASE_URL from "./api";
import "./RiskAssessment.css";

const RISK_API_URL = `${API_BASE_URL}/api/risk/assess`;
const RISK_HISTORY_API_URL = `${API_BASE_URL}/api/risk/history`;

const RISK_PERIODS = [
  { label: "7D", days: 7 },
  { label: "30D", days: 30 },
  { label: "90D", days: 90 },
];

function formatPercent(value) {
  if (value === null || value === undefined || value === "") return "N/A";

  const number = Number(value);
  return Number.isFinite(number) ? `${number.toFixed(2)}%` : "N/A";
}

function formatDate(value) {
  if (!value) return "Unavailable";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Unavailable";

  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function getRiskClass(level) {
  const normalized = String(level || "")
    .toLowerCase()
    .replace(/[_\s]+/g, "-");

  if (normalized === "low") return "risk-low";
  if (normalized === "moderate" || normalized === "medium") {
    return "risk-moderate";
  }
  if (normalized === "high") return "risk-high";
  if (normalized === "very-high") return "risk-very-high";

  return "risk-unknown";
}

function MetricCard({ title, value, description, icon }) {
  return (
    <article className="risk-metric-card">
      <div className="risk-metric-heading">
        <span>{title}</span>
        <span className="risk-metric-icon">{icon}</span>
      </div>
      <strong className="risk-metric-value">{value}</strong>
      <span className="risk-metric-description">{description}</span>
    </article>
  );
}

function normalizeAssessment(record) {
  const volatility = record.volatility || {};
  const drawdown = record.maximum_drawdown || {};
  const observations = record.observations || {};

  return {
    ...record,

    volatility_percent:
      volatility.annualized_percent ??
      record.volatility_percent ??
      null,

    maximum_drawdown_percent:
      drawdown.percent ??
      record.maximum_drawdown_percent ??
      null,

    details: {
      ...(record.details || {}),

      period_days:
        record.period_days ??
        record.details?.period_days ??
        null,

      data_source:
        record.data_source ??
        record.details?.data_source ??
        "Historical market data",

      valid_price_observations:
        observations.price_points ??
        record.details?.valid_price_observations ??
        null,

      daily_closing_observations:
        observations.daily_closes ??
        record.details?.daily_closing_observations ??
        null,

      daily_return_observations:
        observations.daily_returns ??
        record.details?.daily_return_observations ??
        null,

      volatility_classification:
        volatility.classification ??
        record.details?.volatility_classification ??
        "Unavailable",

      drawdown_classification:
        drawdown.classification ??
        record.details?.drawdown_classification ??
        "Unavailable",

      methodology:
        record.methodology ??
        record.details?.methodology ??
        "",

      classification_note:
        record.classification_note ??
        record.details?.classification_note ??
        "",
    },
  };
}

function RiskAssessment({ coins = [], initialCoin = "bitcoin" }) {
  const [selectedCoin, setSelectedCoin] = useState(initialCoin);
  const [selectedDays, setSelectedDays] = useState(30);
  const [assessment, setAssessment] = useState(null);
  const [history, setHistory] = useState([]);
  const [assessing, setAssessing] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");

  useEffect(() => {
    if (
      coins.length > 0 &&
      !coins.some((coin) => coin.id === selectedCoin)
    ) {
      setSelectedCoin(coins[0].id);
    }
  }, [coins, selectedCoin]);

  const selectedCoinDetails = useMemo(
    () => coins.find((coin) => coin.id === selectedCoin),
    [coins, selectedCoin]
  );

  const loadHistory = useCallback(async () => {
    if (!selectedCoin) return;

    setHistoryLoading(true);
    setHistoryError("");

    try {
      const url =
        `${RISK_HISTORY_API_URL}?coin=${encodeURIComponent(selectedCoin)}&limit=10`;

      const response = await fetch(url, { cache: "no-store" });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message ||
          result.error ||
          `Server returned HTTP ${response.status}`
        );
      }

      const records =
        result.risk_assessments ??
        result.assessments ??
        result.history ??
        [];

      if (!Array.isArray(records)) {
        throw new Error(
          "The server returned an unexpected assessment history format."
        );
      }

      setHistory(records);
    } catch (err) {
      console.error("CryptoFin risk history error:", err);
      setHistory([]);
      setHistoryError(
        err.message || "Unable to retrieve assessment history."
      );
    } finally {
      setHistoryLoading(false);
    }
  }, [selectedCoin]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const runAssessment = async () => {
    if (!selectedCoin) {
      setError("Select a cryptocurrency before starting an assessment.");
      return;
    }

    setAssessing(true);
    setError("");
    setAssessment(null);

    try {
      const response = await fetch(RISK_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          coin_id: selectedCoin,
          days: selectedDays,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message ||
          result.error ||
          `Risk assessment failed with HTTP ${response.status}`
        );
      }

      const record = result.risk_assessment ?? result;

      if (!record || !record.risk_level) {
        throw new Error(
          "The server returned an incomplete risk assessment."
        );
      }

      setAssessment(normalizeAssessment(record));
      await loadHistory();
    } catch (err) {
      console.error("CryptoFin risk assessment error:", err);
      setError(
        err.message || "Unable to complete the risk assessment."
      );
    } finally {
      setAssessing(false);
    }
  };

  const details = assessment?.details || {};
  const riskLevel = assessment?.risk_level || "";
  const volatility = assessment?.volatility_percent;
  const drawdown = assessment?.maximum_drawdown_percent;

  return (
    <section className="risk-assessment-section" id="risk-assessment">
      <div className="risk-page-heading">
        <div>
          <div className="risk-eyebrow">CRYPTOFIN ANALYTICS</div>
          <h2>Risk Assessment</h2>
          <p>
            Evaluate historical cryptocurrency volatility and maximum
            drawdown using market observations.
          </p>
        </div>
        <div className="risk-heading-icon">◉</div>
      </div>

      <div className="risk-panel risk-controls-panel">
        <div className="risk-panel-heading">
          <div>
            <h3>Assessment configuration</h3>
            <p>Select an asset and historical period for analysis.</p>
          </div>
          <span className="risk-data-label">HISTORICAL ANALYSIS</span>
        </div>

        <div className="risk-controls">
          <div className="risk-field">
            <label htmlFor="risk-coin">Cryptocurrency</label>
            <select
              id="risk-coin"
              value={selectedCoin}
              onChange={(event) => {
                setSelectedCoin(event.target.value);
                setAssessment(null);
                setError("");
              }}
            >
              {coins.length === 0 && (
                <option value="bitcoin">Bitcoin</option>
              )}

              {coins.map((coin) => (
                <option key={coin.id} value={coin.id}>
                  {coin.name} ({coin.symbol?.toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <div className="risk-field">
            <label>Analysis period</label>
            <div className="risk-period-control">
              {RISK_PERIODS.map((period) => (
                <button
                  key={period.days}
                  type="button"
                  className={
                    selectedDays === period.days ? "selected" : ""
                  }
                  onClick={() => {
                    setSelectedDays(period.days);
                    setAssessment(null);
                    setError("");
                  }}
                  aria-pressed={selectedDays === period.days}
                >
                  {period.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="risk-assess-button"
            onClick={runAssessment}
            disabled={assessing || !selectedCoin}
          >
            {assessing ? (
              <>
                <span className="risk-button-spinner"></span>
                Analysing...
              </>
            ) : (
              <>◉ Assess risk</>
            )}
          </button>
        </div>

        <div className="risk-config-note">
          Selected asset:{" "}
          <strong>{selectedCoinDetails?.name || selectedCoin}</strong>
          <span>·</span>
          Period: <strong>{selectedDays} days</strong>
          <span>·</span>
          Currency: <strong>INR</strong>
        </div>
      </div>

      {error && (
        <div className="risk-error" role="alert">
          <strong>Assessment could not be completed</strong>
          <span>{error}</span>
          <p>
            A reliable volatility result requires sufficient daily
            observations. Try a longer period if the selected asset has
            limited history.
          </p>
        </div>
      )}

      {assessment && (
        <div className="risk-results">
          <div className="risk-result-heading">
            <div>
              <span className="risk-eyebrow">ASSESSMENT RESULT</span>
              <h3>
                {assessment.coin?.name ||
                  selectedCoinDetails?.name ||
                  selectedCoin}
                <span>
                  {" "}(
                  {assessment.coin?.symbol?.toUpperCase() ||
                    selectedCoinDetails?.symbol?.toUpperCase() ||
                    selectedCoin}
                  )
                </span>
              </h3>
            </div>

            <span
              className={`risk-level-badge ${getRiskClass(riskLevel)}`}
            >
              {riskLevel} Risk
            </span>
          </div>

          <div className="risk-metrics-grid">
            <MetricCard
              title="Annualized volatility"
              value={formatPercent(volatility)}
              description="Annualized standard deviation of daily returns"
              icon="∿"
            />

            <MetricCard
              title="Maximum drawdown"
              value={formatPercent(drawdown)}
              description="Largest peak-to-trough historical decline"
              icon="↘"
            />

            <MetricCard
              title="Daily return observations"
              value={details.daily_return_observations ?? "N/A"}
              description="Daily closing-price returns used for volatility"
              icon="▤"
            />

            <MetricCard
              title="Price observations"
              value={details.valid_price_observations ?? "N/A"}
              description="Valid historical prices processed"
              icon="⌁"
            />
          </div>

          <div className="risk-breakdown-panel">
            <div className="risk-panel-heading">
              <div>
                <h3>Risk factor breakdown</h3>
                <p>
                  Individual classifications used to determine overall risk.
                </p>
              </div>
            </div>

            <div className="risk-factor-row">
              <div>
                <strong>Volatility</strong>
                <span>Measures variation in daily returns</span>
              </div>

              <div className="risk-factor-result">
                <strong>{formatPercent(volatility)}</strong>
                <span
                  className={`risk-small-badge ${getRiskClass(
                    details.volatility_classification
                  )}`}
                >
                  {details.volatility_classification || "Unavailable"}
                </span>
              </div>
            </div>

            <div className="risk-factor-row">
              <div>
                <strong>Maximum drawdown</strong>
                <span>
                  Measures the largest historical peak-to-trough fall
                </span>
              </div>

              <div className="risk-factor-result">
                <strong>{formatPercent(drawdown)}</strong>
                <span
                  className={`risk-small-badge ${getRiskClass(
                    details.drawdown_classification
                  )}`}
                >
                  {details.drawdown_classification || "Unavailable"}
                </span>
              </div>
            </div>

            <div className="risk-method-note">
              {details.classification_note ||
                "The overall classification uses the more severe of the volatility and drawdown classifications."}
            </div>
          </div>

          <div className="risk-metadata">
            <span>
              Assessment ID:{" "}
              <strong>{assessment.assessment_id ?? "N/A"}</strong>
            </span>

            <span>
              Period: <strong>{details.period_days ?? selectedDays} days</strong>
            </span>

            <span>
              Data source:{" "}
              <strong>{details.data_source || "Historical market data"}</strong>
            </span>

            <span>
              Assessed: <strong>{formatDate(assessment.assessed_at)}</strong>
            </span>
          </div>
        </div>
      )}

      <div className="risk-panel risk-history-panel">
        <div className="risk-panel-heading">
          <div>
            <h3>Assessment history</h3>
            <p>
              Previously saved risk assessments for the selected cryptocurrency.
            </p>
          </div>

          <button
            type="button"
            className="risk-history-refresh"
            onClick={loadHistory}
            disabled={historyLoading}
          >
            {historyLoading ? "Loading..." : "↻ Refresh"}
          </button>
        </div>

        {historyError && (
          <div className="risk-history-error">{historyError}</div>
        )}

        {historyLoading ? (
          <div className="risk-history-empty">
            Loading saved assessments...
          </div>
        ) : history.length === 0 ? (
          <div className="risk-history-empty">
            No saved assessments found for this asset yet. Run an assessment
            to create the first record.
          </div>
        ) : (
          <div className="risk-history-table-wrap">
            <table className="risk-history-table">
              <thead>
                <tr>
                  <th>DATE</th>
                  <th>PERIOD</th>
                  <th>VOLATILITY</th>
                  <th>MAX DRAWDOWN</th>
                  <th>RISK LEVEL</th>
                </tr>
              </thead>

              <tbody>
                {history.map((item, index) => (
                  <tr key={item.assessment_id ?? index}>
                    <td>{formatDate(item.assessed_at)}</td>
                    <td>{item.details?.period_days ?? "—"} days</td>
                    <td>{formatPercent(item.volatility_percent)}</td>
                    <td>{formatPercent(item.maximum_drawdown_percent)}</td>
                    <td>
                      <span
                        className={`risk-small-badge ${getRiskClass(
                          item.risk_level
                        )}`}
                      >
                        {item.risk_level || "Unknown"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="risk-methodology-panel">
        <div className="risk-methodology-icon">ⓘ</div>
        <div>
          <h3>Methodology and limitations</h3>
          <p>
            Annualized volatility is calculated from daily closing-price
            returns using sample standard deviation multiplied by the square
            root of 365. Maximum drawdown is calculated from chronological
            historical price observations.
          </p>
          <p>
            {details.methodology ||
              "Results depend on the available historical observations and the selected assessment period."}
          </p>
          <p>
            Risk thresholds are project-defined analytical heuristics, not
            universal financial standards. Historical risk metrics do not
            predict future performance and are not investment advice.
          </p>
        </div>
      </div>
    </section>
  );
}

export default RiskAssessment;