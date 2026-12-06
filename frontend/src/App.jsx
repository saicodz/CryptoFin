import { useCallback, useEffect, useMemo, useState } from "react";
import "./App.css";
import "./HistoricalChart.css";
import API_BASE_URL from "./api";
import RiskAssessment from "./RiskAssessment";
import PriceForecasting from "./PriceForecasting";
import FraudDetection from "./FraudDetection";
import TraditionalFinanceComparison from "./TraditionalFinanceComparison";

const API_URL = `${API_BASE_URL}/api/market/prices`;
const HISTORY_API_URL = `${API_BASE_URL}/api/market/history`;

const PERIODS = [
  { label: "1D", days: 1 },
  { label: "7D", days: 7 },
  { label: "30D", days: 30 },
  { label: "90D", days: 90 },
];

const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const compactCurrencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  notation: "compact",
  maximumFractionDigits: 2,
});

function parseValidPrice(value) {
  if (
    value === null ||
    value === undefined ||
    (typeof value === "string" && value.trim() === "")
  ) {
    return null;
  }

  const price = Number(value);
  return Number.isFinite(price) && price >= 0 ? price : null;
}

function formatINR(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? currencyFormatter.format(value)
    : "N/A";
}

function formatCompactINR(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? compactCurrencyFormatter.format(value)
    : "N/A";
}

function formatPercentage(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "N/A";
  }

  return `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function formatDate(value) {
  if (!value) return "Waiting for data";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unavailable";

  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatChartDate(value) {
  if (!value) return "";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function HistoricalChart({ history, loading }) {
  const width = 800;
  const height = 300;
  const left = 100;
  const right = 28;
  const top = 25;
  const bottom = 52;

  const chartWidth = width - left - right;
  const chartHeight = height - top - bottom;

  const [activePoint, setActivePoint] = useState(null);

  const chartData = useMemo(() => {
    if (!Array.isArray(history)) return [];

    return history
      .map((item) => ({
        price: parseValidPrice(item.price_inr),
        recordedAt: item.recorded_at,
        timestamp: new Date(item.recorded_at).getTime(),
      }))
      .filter(
        (item) =>
          item.price !== null &&
          Number.isFinite(item.timestamp)
      )
      .sort((a, b) => a.timestamp - b.timestamp);
  }, [history]);

  const chart = useMemo(() => {
    if (chartData.length === 0) {
      return { points: [], yTicks: [] };
    }

    const prices = chartData.map((item) => item.price);
    const minimum = Math.min(...prices);
    const maximum = Math.max(...prices);
    const difference = maximum - minimum;

    const padding =
      difference === 0
        ? Math.max(Math.abs(maximum) * 0.01, 1)
        : difference * 0.15;

    const minValue = Math.max(0, minimum - padding);
    const maxValue = maximum + padding;
    const valueRange = maxValue - minValue || 1;

    const firstTimestamp = chartData[0].timestamp;
    const lastTimestamp = chartData[chartData.length - 1].timestamp;
    const timeRange = lastTimestamp - firstTimestamp;

    const points = chartData.map((item) => {
      const x =
        timeRange === 0
          ? left + chartWidth / 2
          : left +
            ((item.timestamp - firstTimestamp) / timeRange) * chartWidth;

      const y =
        top + ((maxValue - item.price) / valueRange) * chartHeight;

      return {
        x,
        y,
        price: item.price,
        recordedAt: item.recordedAt,
        timestamp: item.timestamp,
      };
    });

    const yTicks = [0, 1, 2, 3].map((step) => ({
      y: top + (step / 3) * chartHeight,
      value: maxValue - (step / 3) * valueRange,
    }));

    return { points, yTicks };
  }, [chartData, chartWidth, chartHeight]);

  const points = chart.points;
  const linePoints = points
    .map((point) => `${point.x},${point.y}`)
    .join(" ");

  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];
  const selectedPoint =
    activePoint !== null ? points[activePoint] : null;

  useEffect(() => {
    setActivePoint(null);
  }, [history]);

  if (loading) {
    return (
      <div className="chart-empty">
        <div className="chart-loader"></div>
        Loading historical observations...
      </div>
    );
  }

  if (points.length === 0) {
    return (
      <div className="chart-empty">
        <span className="chart-empty-icon">⌁</span>
        <strong>No historical observations available</strong>
        <span>
          Synchronize market data to start building this cryptocurrency's
          history.
        </span>
      </div>
    );
  }

  const tooltipLeft = selectedPoint
    ? Math.max(15, Math.min(85, (selectedPoint.x / width) * 100))
    : 0;

  return (
    <div className="historical-chart">
      <div className="chart-observation-info">
        {points.length} valid observation{points.length === 1 ? "" : "s"}
        {" · "}
        {points.length === 1
          ? "One observation cannot show a price trend"
          : "Chronological price history"}
      </div>

      <div className="chart-visual">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="group"
          aria-label="Historical cryptocurrency price chart in Indian rupees"
          preserveAspectRatio="xMidYMid meet"
        >
          {chart.yTicks.map((tick, index) => (
            <g key={index}>
              <line
                x1={left}
                y1={tick.y}
                x2={width - right}
                y2={tick.y}
                className="chart-grid-line"
              />
              <text
                x={left - 12}
                y={tick.y + 4}
                textAnchor="end"
                className="chart-axis-label"
              >
                {formatCompactINR(tick.value)}
              </text>
            </g>
          ))}

          {points.length > 1 && (
            <polygon
              points={`${firstPoint.x},${top + chartHeight} ${linePoints} ${lastPoint.x},${top + chartHeight}`}
              className="chart-area"
            />
          )}

          {points.length > 1 && (
            <polyline points={linePoints} className="chart-line" />
          )}

          {points.map((point, index) => (
            <circle
              key={`${point.timestamp}-${index}`}
              cx={point.x}
              cy={point.y}
              r={activePoint === index ? 8 : 5}
              className={`chart-point ${
                activePoint === index ? "active" : ""
              }`}
              tabIndex={0}
              role="button"
              aria-label={`${formatINR(point.price)} recorded at ${formatDate(point.recordedAt)}`}
              onMouseEnter={() => setActivePoint(index)}
              onMouseLeave={() => setActivePoint(null)}
              onFocus={() => setActivePoint(index)}
              onBlur={() => setActivePoint(null)}
              onClick={() =>
                setActivePoint((current) =>
                  current === index ? null : index
                )
              }
            />
          ))}

          {firstPoint && (
            <text
              x={left}
              y={height - 13}
              textAnchor="start"
              className="chart-date-label"
            >
              {formatChartDate(firstPoint.recordedAt)}
            </text>
          )}

          {lastPoint && points.length > 1 && (
            <text
              x={width - right}
              y={height - 13}
              textAnchor="end"
              className="chart-date-label"
            >
              {formatChartDate(lastPoint.recordedAt)}
            </text>
          )}
        </svg>

        {selectedPoint && (
          <div
            className="chart-tooltip"
            style={{
              left: `${tooltipLeft}%`,
              top: `${(selectedPoint.y / height) * 100}%`,
            }}
          >
            <strong>{formatINR(selectedPoint.price)}</strong>
            <span>{formatDate(selectedPoint.recordedAt)}</span>
          </div>
        )}
      </div>

      <div className="chart-legend">
        <span className="chart-legend-dot"></span>
        Recorded market price (INR)
      </div>
    </div>
  );
}

function App() {
  const [marketData, setMarketData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("rank");

  const [selectedCoin, setSelectedCoin] = useState("bitcoin");
  const [selectedDays, setSelectedDays] = useState(7);
  const [historyRequest, setHistoryRequest] = useState(0);
  const [historicalData, setHistoricalData] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");

  const fetchMarketData = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);

    try {
      const response = await fetch(API_URL);

      if (!response.ok) {
        throw new Error(`Server returned HTTP ${response.status}`);
      }

      const result = await response.json();

      if (!result.market_data || !Array.isArray(result.market_data.coins)) {
        throw new Error("Invalid market data received from the server.");
      }

      setMarketData(result.market_data);
      setError("");
    } catch (err) {
      console.error("CryptoFin market API error:", err);
      setError(err.message || "Unable to connect to CryptoFin backend.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchMarketData();

    const interval = setInterval(() => {
      fetchMarketData(true);
    }, 60000);

    return () => clearInterval(interval);
  }, [fetchMarketData]);

  useEffect(() => {
    if (!selectedCoin) return;

    const controller = new AbortController();

    async function fetchHistoricalData() {
      setHistoryLoading(true);
      setHistoryError("");
      setHistoricalData(null);

      try {
        const url =
          `${HISTORY_API_URL}?coin=${encodeURIComponent(selectedCoin)}` +
          `&days=${selectedDays}`;

        const response = await fetch(url, {
          signal: controller.signal,
          cache: "no-store",
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.message || `Server returned HTTP ${response.status}`
          );
        }

        if (!result.historical_data) {
          throw new Error("Invalid historical data received.");
        }

        setHistoricalData(result.historical_data);
      } catch (err) {
        if (err.name !== "AbortError") {
          console.error("CryptoFin historical API error:", err);
          setHistoryError(
            err.message || "Unable to retrieve historical market data."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setHistoryLoading(false);
        }
      }
    }

    fetchHistoricalData();
    return () => controller.abort();
  }, [selectedCoin, selectedDays, historyRequest]);

  const coins = marketData?.coins || [];

  const filteredCoins = useMemo(() => {
    const query = search.trim().toLowerCase();

    const filtered = coins.filter(
      (coin) =>
        !query ||
        coin.name?.toLowerCase().includes(query) ||
        coin.symbol?.toLowerCase().includes(query) ||
        coin.id?.toLowerCase().includes(query)
    );

    return [...filtered].sort((a, b) => {
      if (sortBy === "price") {
        return (b.current_price || 0) - (a.current_price || 0);
      }

      if (sortBy === "change") {
        return (
          (b.price_change_percentage_24h ?? -Infinity) -
          (a.price_change_percentage_24h ?? -Infinity)
        );
      }

      if (sortBy === "volume") {
        return (b.total_volume || 0) - (a.total_volume || 0);
      }

      return (
        (a.market_cap_rank || Infinity) -
        (b.market_cap_rank || Infinity)
      );
    });
  }, [coins, search, sortBy]);

  const statistics = useMemo(() => {
    const totalMarketCap = coins.reduce(
      (sum, coin) => sum + (coin.market_cap || 0),
      0
    );

    const totalVolume = coins.reduce(
      (sum, coin) => sum + (coin.total_volume || 0),
      0
    );

    const gainers = coins.filter(
      (coin) =>
        typeof coin.price_change_percentage_24h === "number" &&
        coin.price_change_percentage_24h > 0
    ).length;

    const losers = coins.filter(
      (coin) =>
        typeof coin.price_change_percentage_24h === "number" &&
        coin.price_change_percentage_24h < 0
    ).length;

    return { totalMarketCap, totalVolume, gainers, losers };
  }, [coins]);

  const movers = useMemo(
    () =>
      coins
        .filter(
          (coin) =>
            typeof coin.price_change_percentage_24h === "number"
        )
        .sort(
          (a, b) =>
            Math.abs(b.price_change_percentage_24h) -
            Math.abs(a.price_change_percentage_24h)
        )
        .slice(0, 5),
    [coins]
  );

  const maxMover = Math.max(
    1,
    ...movers.map((coin) =>
      Math.abs(coin.price_change_percentage_24h)
    )
  );

  const selectedCoinDetails = coins.find(
    (coin) => coin.id === selectedCoin
  );

  const history = historicalData?.history || [];

  const validHistory = useMemo(() => {
    if (!Array.isArray(history)) return [];

    return history
      .map((item) => ({
        ...item,
        price_inr: parseValidPrice(item.price_inr),
        timestamp: new Date(item.recorded_at).getTime(),
      }))
      .filter(
        (item) =>
          item.price_inr !== null &&
          Number.isFinite(item.timestamp)
      )
      .sort((a, b) => a.timestamp - b.timestamp);
  }, [history]);

  const validHistoryPrices = validHistory.map(
    (item) => item.price_inr
  );

  const highestPrice = validHistoryPrices.length
    ? Math.max(...validHistoryPrices)
    : null;

  const lowestPrice = validHistoryPrices.length
    ? Math.min(...validHistoryPrices)
    : null;

  const firstPrice = validHistoryPrices[0];
  const lastPrice = validHistoryPrices[validHistoryPrices.length - 1];

  const historicalChange =
    validHistoryPrices.length >= 2 && firstPrice !== 0
      ? ((lastPrice - firstPrice) / firstPrice) * 100
      : null;

  const latestHistoryObservation =
    validHistory[validHistory.length - 1];

  const updatedAt = marketData?.fetched_at;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">C</div>
          <div>
            <h1>CryptoFin</h1>
            <span>MARKET INTELLIGENCE</span>
          </div>
        </div>

        <div className="sidebar-section">
          <p className="sidebar-label">WORKSPACE</p>
          <a className="nav-link active" href="#overview">
            <span>▦</span> Overview
          </a>
          <a className="nav-link" href="#markets">
            <span>◈</span> Market Data
          </a>
          <a className="nav-link" href="#performance">
            <span>↗</span> Performance
          </a>
        </div>

        <div className="sidebar-section">
          <p className="sidebar-label">ANALYTICS</p>
          <a className="nav-link" href="#historical-analytics">
            <span>⌁</span> Historical Analytics
          </a>
          <a className="nav-link" href="#risk-assessment">
            <span>◉</span> Risk Assessment
          </a>
          <a className="nav-link" href="#price-forecasting">
            <span>⌁</span> Price Forecasting
          </a>
          <a className="nav-link" href="#fraud-detection">
            <span>⬡</span> Fraud Detection
          </a>
          <a className="nav-link" href="#traditional-finance">
            <span>⇄</span> Traditional Finance
          </a>
        </div>

        <div className="sidebar-bottom">
          <div className="system-status">
            <span className="status-dot"></span>
            <div>
              <strong>System online</strong>
              <span>Local environment</span>
            </div>
          </div>
          <p className="sidebar-version">CryptoFin · Development v1.0</p>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <span>/</span> Overview
          </div>
          <div className="topbar-right">
            <span className="currency-badge">INR · ₹</span>
            <div className="profile-avatar">CF</div>
          </div>
        </header>

        <section className="page-content" id="overview">
          <div className="page-heading">
            <div>
              <div className="eyebrow">CRYPTOFIN INTELLIGENCE PLATFORM</div>
              <h2>Market Overview</h2>
              <p>
                Monitor cryptocurrency market activity and financial
                data in one place.
              </p>
            </div>

            <button
              className="refresh-button"
              onClick={() => fetchMarketData()}
              disabled={refreshing}
            >
              <span
                className={
                  refreshing ? "refresh-icon spinning" : "refresh-icon"
                }
              >
                ↻
              </span>
              {refreshing ? "Refreshing..." : "Refresh data"}
            </button>
          </div>

          {error && (
            <div className="error-banner">
              <span>!</span>
              <div>
                <strong>Market data connection issue</strong>
                <p>{error}</p>
              </div>
              <button onClick={() => fetchMarketData()}>Try again</button>
            </div>
          )}

          <div className="market-status-row">
            <div className="live-indicator">
              <span className="status-dot"></span>
              {marketData
                ? "MARKET DATA AVAILABLE"
                : "CONNECTING TO MARKET DATA"}
            </div>
            <div className="updated-label">
              Source: <strong>{marketData?.source || "CoinGecko"}</strong>
              <span className="separator">·</span>
              Updated: {formatDate(updatedAt)}
            </div>
          </div>

          <section className="stats-grid">
            <article className="stat-card">
              <div className="stat-heading">
                <span>Tracked cryptocurrencies</span>
                <span className="stat-icon purple">◈</span>
              </div>
              <div className="stat-value">
                {loading ? "—" : coins.length}
              </div>
              <div className="stat-description">
                Assets currently received from CoinGecko
              </div>
            </article>

            <article className="stat-card">
              <div className="stat-heading">
                <span>Tracked market capitalisation</span>
                <span className="stat-icon blue">▤</span>
              </div>
              <div className="stat-value stat-money">
                {loading ? "—" : formatCompactINR(statistics.totalMarketCap)}
              </div>
              <div className="stat-description">
                Combined value of tracked assets only
              </div>
            </article>

            <article className="stat-card">
              <div className="stat-heading">
                <span>Tracked 24H volume</span>
                <span className="stat-icon green">⇅</span>
              </div>
              <div className="stat-value stat-money">
                {loading ? "—" : formatCompactINR(statistics.totalVolume)}
              </div>
              <div className="stat-description">
                Combined reported trading volume
              </div>
            </article>

            <article className="stat-card">
              <div className="stat-heading">
                <span>24H market direction</span>
                <span className="stat-icon orange">↗</span>
              </div>
              <div className="direction-values">
                <strong className="positive-text">
                  {statistics.gainers} <span>Gainers</span>
                </strong>
                <strong className="negative-text">
                  {statistics.losers} <span>Losers</span>
                </strong>
              </div>
              <div className="stat-description">
                Based on available 24-hour price changes
              </div>
            </article>
          </section>

          <section className="content-grid">
            <article className="panel market-panel" id="markets">
              <div className="panel-header">
                <div>
                  <h3>Cryptocurrency Markets</h3>
                  <p>Live market prices and asset information</p>
                </div>
                <span className="panel-count">{coins.length} ASSETS</span>
              </div>

              <div className="table-controls">
                <div className="search-box">
                  <span>⌕</span>
                  <input
                    type="search"
                    placeholder="Search cryptocurrency..."
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>

                <select
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value)}
                  aria-label="Sort cryptocurrencies"
                >
                  <option value="rank">Market rank</option>
                  <option value="price">Price: High to low</option>
                  <option value="change">24H change</option>
                  <option value="volume">Volume: High to low</option>
                </select>
              </div>

              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>ASSET</th>
                      <th>PRICE</th>
                      <th>24H CHANGE</th>
                      <th>MARKET CAP</th>
                      <th>VOLUME (24H)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading && coins.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="empty-state">
                          Loading cryptocurrency market data...
                        </td>
                      </tr>
                    ) : filteredCoins.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="empty-state">
                          No matching cryptocurrencies found.
                        </td>
                      </tr>
                    ) : (
                      filteredCoins.map((coin, index) => {
                        const change = coin.price_change_percentage_24h;
                        const positive =
                          typeof change === "number" && change >= 0;

                        return (
                          <tr key={coin.id}>
                            <td className="rank-cell">
                              {coin.market_cap_rank || index + 1}
                            </td>
                            <td>
                              <div className="asset-cell">
                                {coin.image ? (
                                  <img
                                    src={coin.image}
                                    alt=""
                                    className="coin-image"
                                    loading="lazy"
                                  />
                                ) : (
                                  <div className="coin-placeholder">
                                    {coin.symbol?.charAt(0)?.toUpperCase() || "?"}
                                  </div>
                                )}
                                <div className="asset-name">
                                  <strong>{coin.name}</strong>
                                  <span>{coin.symbol?.toUpperCase()}</span>
                                </div>
                              </div>
                            </td>
                            <td className="price-cell">
                              {formatINR(coin.current_price)}
                            </td>
                            <td>
                              <span
                                className={
                                  positive
                                    ? "change-badge positive"
                                    : typeof change === "number"
                                      ? "change-badge negative"
                                      : "change-badge neutral"
                                }
                              >
                                {formatPercentage(change)}
                              </span>
                            </td>
                            <td>{formatCompactINR(coin.market_cap)}</td>
                            <td>{formatCompactINR(coin.total_volume)}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="table-footer">
                <span>
                  Showing {filteredCoins.length} of {coins.length} tracked assets
                </span>
                <span>Values displayed in INR</span>
              </div>
            </article>

            <article className="panel performance-panel" id="performance">
              <div className="panel-header">
                <div>
                  <h3>24H Performance</h3>
                  <p>Largest absolute price movements</p>
                </div>
                <span className="performance-icon">↗</span>
              </div>

              {loading && coins.length === 0 ? (
                <div className="empty-state">
                  Loading performance data...
                </div>
              ) : movers.length === 0 ? (
                <div className="empty-state">
                  No 24-hour performance data available.
                </div>
              ) : (
                <div className="movers-list">
                  {movers.map((coin) => {
                    const change = coin.price_change_percentage_24h;
                    const positive = change >= 0;
                    const width = Math.max(
                      3,
                      (Math.abs(change) / maxMover) * 100
                    );

                    return (
                      <div className="mover-item" key={coin.id}>
                        <div className="mover-top">
                          <div className="mover-asset">
                            {coin.image && (
                              <img
                                src={coin.image}
                                alt=""
                                loading="lazy"
                              />
                            )}
                            <strong>{coin.symbol?.toUpperCase()}</strong>
                          </div>
                          <strong
                            className={
                              positive ? "positive-text" : "negative-text"
                            }
                          >
                            {formatPercentage(change)}
                          </strong>
                        </div>
                        <div className="bar-track">
                          <div
                            className={`bar-fill ${
                              positive ? "bar-positive" : "bar-negative"
                            }`}
                            style={{ width: `${width}%` }}
                          ></div>
                        </div>
                        <div className="mover-name">{coin.name}</div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="performance-note">
                <span>ⓘ</span>
                Historical price performance is not a prediction of future returns.
              </div>
            </article>
          </section>

          <section
            className="panel historical-panel"
            id="historical-analytics"
          >
            <div className="panel-header historical-header">
              <div>
                <h3>Historical Price Analytics</h3>
                <p>
                  Historical prices from CoinGecko, with local database
                  fallback when available.
                </p>
              </div>
              <span className="historical-source">
                HISTORICAL MARKET DATA
              </span>
            </div>

            <div className="historical-controls">
              <div className="historical-select-group">
                <label htmlFor="historical-coin">Cryptocurrency</label>
                <select
                  id="historical-coin"
                  value={selectedCoin}
                  onChange={(event) => setSelectedCoin(event.target.value)}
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

              <div className="period-control" aria-label="Historical period">
                {PERIODS.map((period) => (
                  <button
                    key={period.days}
                    type="button"
                    className={
                      selectedDays === period.days ? "selected" : ""
                    }
                    onClick={() => {
                      setSelectedDays(period.days);
                      setHistoryRequest((value) => value + 1);
                    }}
                    aria-pressed={selectedDays === period.days}
                    disabled={historyLoading}
                  >
                    {period.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="historical-asset-heading">
              <div>
                <span className="historical-asset-label">SELECTED ASSET</span>
                <h4>
                  {historicalData?.coin?.name ||
                    selectedCoinDetails?.name ||
                    selectedCoin}
                  <span>
                    {historicalData?.coin?.symbol ||
                      selectedCoinDetails?.symbol?.toUpperCase() ||
                      ""}
                  </span>
                </h4>
              </div>

              <div className="historical-current-price">
                <span>Latest historical price</span>
                <strong>
                  {validHistory.length ? formatINR(lastPrice) : "—"}
                </strong>
              </div>
            </div>

            <div className="historical-request-status" aria-live="polite">
              Showing {selectedDays} day{selectedDays === 1 ? "" : "s"} of
              historical data
              {historyLoading ? " · Updating..." : ""}
            </div>

            {historyError && (
              <div className="history-error">
                <strong>Historical data unavailable</strong>
                <span>{historyError}</span>
                <button
                  type="button"
                  onClick={() => setHistoryRequest((value) => value + 1)}
                >
                  Retry
                </button>
              </div>
            )}

            <HistoricalChart history={history} loading={historyLoading} />

            <div className="historical-stat-grid">
              <article className="historical-stat-card">
                <span>Highest recorded price</span>
                <strong>{formatINR(highestPrice)}</strong>
              </article>

              <article className="historical-stat-card">
                <span>Lowest recorded price</span>
                <strong>{formatINR(lowestPrice)}</strong>
              </article>

              <article className="historical-stat-card">
                <span>Change between observations</span>
                <strong
                  className={
                    historicalChange === null
                      ? ""
                      : historicalChange >= 0
                        ? "positive-text"
                        : "negative-text"
                  }
                >
                  {formatPercentage(historicalChange)}
                </strong>
              </article>

              <article className="historical-stat-card">
                <span>Valid observations</span>
                <strong>
                  {historyLoading ? "—" : validHistory.length}
                </strong>
              </article>
            </div>

            <div className="historical-disclaimer">
              <span>ⓘ</span>
              <p>
                This chart displays historical market observations, not
                continuous exchange data. Points are positioned according to
                their recording timestamps. The percentage change compares
                the first and last valid observations in the selected period.
                A short history may contain only a few data points.
              </p>
            </div>

            {latestHistoryObservation && (
              <div className="history-timestamp">
                Latest historical observation:{" "}
                <strong>
                  {formatDate(latestHistoryObservation.recorded_at)}
                </strong>
              </div>
            )}
          </section>

          <div id="risk-assessment">
            <RiskAssessment coins={coins} initialCoin="bitcoin" />
          </div>

          <PriceForecasting coins={coins} />

          <FraudDetection />

          <TraditionalFinanceComparison />

          <footer className="dashboard-footer">
            <div>
              <strong>CryptoFin</strong>
              <span>AI-powered cryptocurrency market intelligence</span>
            </div>
            <span>
              Data source: CoinGecko · Currency: INR · Development version
            </span>
          </footer>
        </section>
      </main>
    </div>
  );
}

export default App;