import { useEffect, useMemo, useState } from "react";
import API_BASE_URL from "./api";
import "./PriceForecasting.css";

const API = `${API_BASE_URL}/api/forecast`;

const HORIZONS = [
  { value: "1d", label: "1 Day" },
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
];

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

function money(value) {
  return Number.isFinite(Number(value)) ? inr.format(Number(value)) : "N/A";
}

function percent(value) {
  if (!Number.isFinite(Number(value))) return "N/A";
  return `${Number(value) > 0 ? "+" : ""}${Number(value).toFixed(2)}%`;
}

function dateLabel(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unavailable"
    : date.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

function ForecastChart({ points }) {
  const width = 850;
  const height = 300;
  const left = 85;
  const right = 25;
  const top = 25;
  const bottom = 45;

  const chart = useMemo(() => {
    if (!Array.isArray(points) || points.length < 2) {
      return { historical: [], forecast: null, ticks: [] };
    }

    const valid = points
      .map((point) => ({
        ...point,
        timestamp: new Date(point.recorded_at).getTime(),
        price: Number(point.price_inr),
      }))
      .filter(
        (point) =>
          Number.isFinite(point.timestamp) &&
          Number.isFinite(point.price) &&
          point.price > 0
      )
      .sort((a, b) => a.timestamp - b.timestamp);

    if (valid.length < 2) {
      return { historical: [], forecast: null, ticks: [] };
    }

    const min = Math.min(...valid.map((point) => point.price));
    const max = Math.max(...valid.map((point) => point.price));
    const padding = Math.max((max - min) * 0.12, max * 0.005);
    const low = Math.max(0, min - padding);
    const high = max + padding;
    const range = high - low || 1;
    const firstTime = valid[0].timestamp;
    const lastTime = valid[valid.length - 1].timestamp;
    const timeRange = lastTime - firstTime || 1;

    const mapped = valid.map((point) => ({
      ...point,
      x: left + ((point.timestamp - firstTime) / timeRange) *
        (width - left - right),
      y: top + ((high - point.price) / range) *
        (height - top - bottom),
    }));

    const historical = mapped.filter((point) => point.type !== "forecast");
    const forecast = mapped.find((point) => point.type === "forecast") || null;

    const ticks = [0, 1, 2, 3].map((index) => ({
      y: top + (index / 3) * (height - top - bottom),
      value: high - (index / 3) * range,
    }));

    return { historical, forecast, ticks };
  }, [points]);

  if (chart.historical.length < 2) {
    return <div className="forecast-chart-empty">Chart data is unavailable.</div>;
  }

  const line = chart.historical
    .map((point) => `${point.x},${point.y}`)
    .join(" ");

  const last = chart.historical[chart.historical.length - 1];

  return (
    <div className="forecast-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img"
        aria-label="Historical prices and forecast endpoint">
        {chart.ticks.map((tick, index) => (
          <g key={index}>
            <line
              x1={left}
              x2={width - right}
              y1={tick.y}
              y2={tick.y}
              className="forecast-grid"
            />
            <text x={left - 10} y={tick.y + 4}
              textAnchor="end" className="forecast-axis">
              {inr.format(tick.value)}
            </text>
          </g>
        ))}

        <polyline points={line} className="forecast-history-line" />

        <circle cx={last.x} cy={last.y} r="5"
          className="forecast-history-dot" />

        {chart.forecast && (
          <>
            <line
              x1={last.x}
              y1={last.y}
              x2={chart.forecast.x}
              y2={chart.forecast.y}
              className="forecast-projection-line"
            />
            <circle
              cx={chart.forecast.x}
              cy={chart.forecast.y}
              r="7"
              className="forecast-projection-dot"
            />
            <text
              x={Math.min(chart.forecast.x, width - right)}
              y={Math.max(15, chart.forecast.y - 14)}
              textAnchor="end"
              className="forecast-projection-label"
            >
              Forecast
            </text>
          </>
        )}
      </svg>
      <div className="forecast-chart-legend">
        <span><i className="legend-history" /> Historical prices</span>
        <span><i className="legend-forecast" /> Forecast endpoint</span>
      </div>
      <p className="forecast-chart-note">
        The dashed segment connects the latest historical observation to the
        selected horizon's forecast endpoint. It is not a simulated
        intermediate price path.
      </p>
    </div>
  );
}

export default function PriceForecasting({ coins = [] }) {
  const [coin, setCoin] = useState("bitcoin");
  const [horizon, setHorizon] = useState("1d");
  const [forecast, setForecast] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (coins.length && !coins.some((item) => item.id === coin)) {
      setCoin(coins[0].id);
    }
  }, [coins, coin]);

  async function loadHistory(selectedCoin) {
    setHistoryLoading(true);
    try {
      const response = await fetch(
        `${API}/history?coin=${encodeURIComponent(selectedCoin)}&limit=10`
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "History unavailable.");
      setHistory(result.history || []);
    } catch (err) {
      console.error("Forecast history:", err);
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function runForecast(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setForecast(null);

    try {
      const response = await fetch(`${API}/predict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coin_id: coin, horizon }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Forecast could not be generated.");
      }

      setForecast(result.forecast);
      await loadHistory(coin);
    } catch (err) {
      setError(err.message || "Unable to connect to the forecasting service.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadHistory(coin);
  }, [coin]);

  const comparison = forecast?.model_comparison
    ? Object.entries(forecast.model_comparison)
    : [];

  return (
    <section className="panel forecasting-panel" id="price-forecasting">
      <div className="panel-header">
        <div>
          <h3>AI Price Forecasting</h3>
          <p>Machine-learning estimates based on historical INR prices</p>
        </div>
        <span className="forecast-tag">EXPERIMENTAL ML</span>
      </div>

      <form className="forecast-controls" onSubmit={runForecast}>
        <label>
          Cryptocurrency
          <select value={coin} onChange={(event) => setCoin(event.target.value)}>
            {coins.length === 0 && <option value="bitcoin">Bitcoin</option>}
            {coins.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.symbol?.toUpperCase()})
              </option>
            ))}
          </select>
        </label>

        <label>
          Forecast horizon
          <select
            value={horizon}
            onChange={(event) => setHorizon(event.target.value)}
          >
            {HORIZONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>

        <button type="submit" disabled={loading || coins.length === 0}>
          {loading ? "Training models..." : "Generate forecast"}
        </button>
      </form>

      {error && <div className="forecast-error">{error}</div>}

      {!forecast && !loading && !error && (
        <div className="forecast-intro">
          <strong>Generate an experimental price estimate</strong>
          <p>
            Select an asset and forecast horizon. CryptoFin will retrieve
            historical observations, evaluate candidate models and display
            the best-performing model on its chronological holdout.
          </p>
        </div>
      )}

      {loading && (
        <div className="forecast-loading">
          Preparing historical data and evaluating machine-learning models...
        </div>
      )}

      {forecast && (
        <>
          <div className="forecast-result-heading">
            <div>
              <span>SELECTED MODEL</span>
              <strong>{forecast.selected_model}</strong>
            </div>
            <div>
              <span>GENERATED</span>
              <strong>{dateLabel(forecast.generated_at)}</strong>
            </div>
          </div>

          <div className="forecast-metrics-grid">
            <article>
              <span>Latest historical price</span>
              <strong>{money(forecast.current_price_inr)}</strong>
            </article>
            <article>
              <span>{horizon.toUpperCase()} forecast</span>
              <strong>{money(forecast.predicted_price_inr)}</strong>
            </article>
            <article>
              <span>Estimated change</span>
              <strong className={
                forecast.predicted_change_percent >= 0
                  ? "positive-text" : "negative-text"
              }>
                {percent(forecast.predicted_change_percent)}
              </strong>
            </article>
            <article>
              <span>Validation RMSE</span>
              <strong>{money(forecast.metrics?.rmse_inr)}</strong>
            </article>
          </div>

          <div className="forecast-chart-heading">
            <div>
              <h4>Historical data and forecast endpoint</h4>
              <p>Last 168 hourly observations and selected forecast horizon</p>
            </div>
          </div>

          <ForecastChart points={forecast.chart} />

          <div className="forecast-section-heading">
            <h4>Model evaluation</h4>
            <span>Chronological holdout · No random shuffle</span>
          </div>

          <div className="forecast-table-wrap">
            <table className="forecast-table">
              <thead>
                <tr>
                  <th>MODEL</th>
                  <th>MAE (INR)</th>
                  <th>RMSE (INR)</th>
                  <th>MAPE (%)</th>
                </tr>
              </thead>
              <tbody>
                {comparison.map(([name, metrics]) => (
                  <tr key={name}>
                    <td>
                      {name}
                      {name === forecast.selected_model && (
                        <span className="forecast-best"> SELECTED</span>
                      )}
                    </td>
                    <td>{money(metrics.mae_inr)}</td>
                    <td>{money(metrics.rmse_inr)}</td>
                    <td>
                      {metrics.mape_percent == null
                        ? "N/A"
                        : `${metrics.mape_percent.toFixed(2)}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="forecast-evaluation-note">
            Training observations: {forecast.training_observations} ·
            Testing observations: {forecast.testing_observations} ·
            Data source: {forecast.source}
          </div>

          <div className="forecast-disclaimer">
            <strong>Important limitations</strong>
            <p>{forecast.disclaimer}</p>
            <p>
              Forecast probabilities are not provided. Historical validation
              metrics describe past test performance, not certainty about
              future prices. Cryptocurrency markets can change rapidly.
            </p>
          </div>
        </>
      )}

      <div className="forecast-history-section">
        <div className="forecast-section-heading">
          <h4>Saved forecast history</h4>
          <span>{historyLoading ? "Loading..." : `${history.length} records`}</span>
        </div>

        {history.length === 0 ? (
          <p className="forecast-history-empty">
            No saved forecasts for this asset yet.
          </p>
        ) : (
          <div className="forecast-table-wrap">
            <table className="forecast-table">
              <thead>
                <tr>
                  <th>DATE</th>
                  <th>HORIZON</th>
                  <th>MODEL</th>
                  <th>ESTIMATED PRICE</th>
                  <th>RMSE</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.prediction_id}>
                    <td>{dateLabel(item.predicted_at)}</td>
                    <td>{item.horizon}</td>
                    <td>{item.model_name}</td>
                    <td>{money(item.predicted_price_inr)}</td>
                    <td>{money(item.rmse_inr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}