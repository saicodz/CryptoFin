
import { useMemo, useState } from "react";
import "./TraditionalFinanceComparison.css";

const dimensions = [
  {
    title: "Transaction processing",
    traditional:
      "Bank transfers may use business-hour, banking-network or scheme-specific processing windows.",
    crypto:
      "Public blockchain transfers can be submitted at any time; confirmation depends on the network and congestion.",
    note:
      "A submitted blockchain transaction is not necessarily confirmed or irreversible immediately.",
  },
  {
    title: "Operating availability",
    traditional:
      "Bank branches and some payment or settlement services follow operating schedules, while digital payment rails may run continuously.",
    crypto:
      "Many public blockchain networks operate around the clock, subject to network, exchange and service availability.",
    note:
      "Access to a crypto exchange or conversion into fiat may still be restricted by provider hours and local rules.",
  },
  {
    title: "Intermediaries",
    traditional:
      "Banks and payment providers commonly provide account services, customer support, dispute handling and compliance checks.",
    crypto:
      "A user may transact directly on a blockchain, but may still rely on exchanges, custodians or wallet providers.",
    note:
      "Fewer intermediaries do not automatically mean lower total cost or lower risk.",
  },
  {
    title: "Transparency",
    traditional:
      "Account records are generally held by financial institutions and shared with customers and authorized parties.",
    crypto:
      "Public-chain transactions can be visible on a public ledger, although wallet addresses do not inherently reveal real-world identity.",
    note:
      "Public visibility does not mean every blockchain is public, private or equally transparent.",
  },
  {
    title: "Consumer protection",
    traditional:
      "Regulated institutions may provide formal complaint, fraud-reporting and dispute-resolution processes.",
    crypto:
      "Protection varies significantly by asset, platform, custody arrangement and jurisdiction; blockchain transfers may be difficult to reverse.",
    note:
      "Always check the applicable regulator and provider terms in the user's jurisdiction.",
  },
  {
    title: "Price stability",
    traditional:
      "Fiat currencies are not risk-free, but ordinary bank balances are not typically exposed to crypto-token market volatility.",
    crypto:
      "Cryptocurrency prices can change sharply; stablecoins also carry issuer, reserve, liquidity and de-pegging risks.",
    note:
      "Stablecoins are not identical to insured bank deposits or guaranteed cash equivalents.",
  },
];

const ratings = [
  { label: "Availability", traditional: 3, crypto: 5 },
  { label: "Public transaction visibility", traditional: 2, crypto: 5 },
  { label: "Formal dispute processes", traditional: 5, crypto: 2 },
  { label: "Price stability", traditional: 5, crypto: 1 },
];

function ScoreBar({ label, traditional, crypto }) {
  return (
    <div className="tf-score-row">
      <div className="tf-score-label">{label}</div>

      {[
        ["Traditional", traditional, "tf-bank"],
        ["Crypto", crypto, "tf-chain"],
      ].map(([name, value, color]) => (
        <div className="tf-score-line" key={name}>
          <span className="tf-score-name">{name}</span>

          <div className="tf-track">
            <span
              className={`tf-fill ${color}`}
              style={{ width: `${value * 20}%` }}
            />
          </div>

          <b>{value}/5</b>
        </div>
      ))}
    </div>
  );
}

export default function TraditionalFinanceComparison() {
  const [activeTab, setActiveTab] = useState("comparison");
  const [expanded, setExpanded] = useState(0);

  const scoreNote = useMemo(
    () =>
      "Illustrative qualitative ratings only (1 = lower, 5 = higher). They are not measured industry statistics and vary by country, provider and blockchain.",
    []
  );

  return (
    <section className="tf-module" id="traditional-finance">
      <div className="tf-heading">
        <div>
          <div className="tf-eyebrow">FINANCIAL SYSTEMS ANALYSIS</div>
          <h2>Traditional Finance vs Cryptocurrency</h2>
          <p>
            Compare operating models, opportunities, limitations and
            implications for the financial industry.
          </p>
        </div>

        <span className="tf-tag">RESEARCH MODULE</span>
      </div>

      <div className="tf-tabs" role="tablist" aria-label="Comparison views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "comparison"}
          className={activeTab === "comparison" ? "active" : ""}
          onClick={() => setActiveTab("comparison")}
        >
          Side-by-side comparison
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "ratings"}
          className={activeTab === "ratings" ? "active" : ""}
          onClick={() => setActiveTab("ratings")}
        >
          Illustrative ratings
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "implications"}
          className={activeTab === "implications" ? "active" : ""}
          onClick={() => setActiveTab("implications")}
        >
          Future implications
        </button>
      </div>

      {activeTab === "comparison" && (
        <div className="tf-card">
          <div className="tf-table-head">
            <div>COMPARISON AREA</div>
            <div>TRADITIONAL FINANCE</div>
            <div>CRYPTOCURRENCY</div>
          </div>

          {dimensions.map((item, index) => (
            <div className="tf-comparison-item" key={item.title}>
              <button
                type="button"
                className="tf-row-button"
                onClick={() =>
                  setExpanded(expanded === index ? -1 : index)
                }
                aria-expanded={expanded === index}
              >
                <strong>{item.title}</strong>
                <span>{expanded === index ? "−" : "+"}</span>
              </button>

              <div className="tf-row-content">
                <p>{item.traditional}</p>
                <p>{item.crypto}</p>
              </div>

              {expanded === index && (
                <div className="tf-note">
                  <b>Context:</b> {item.note}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {activeTab === "ratings" && (
        <div className="tf-card tf-ratings">
          <h3>Qualitative comparison snapshot</h3>
          <p>{scoreNote}</p>

          {ratings.map((item) => (
            <ScoreBar key={item.label} {...item} />
          ))}

          <div className="tf-note">
            These scores are discussion aids, not universal rankings,
            empirical measurements or recommendations.
          </div>
        </div>
      )}

      {activeTab === "implications" && (
        <div className="tf-implication-grid">
          <article>
            <span>01</span>
            <h3>Payments and settlement</h3>
            <p>
              Tokenization and blockchain settlement may support new
              payment and settlement workflows, while interoperability,
              throughput and legal finality remain important challenges.
            </p>
          </article>

          <article>
            <span>02</span>
            <h3>Banking innovation</h3>
            <p>
              Financial institutions may adopt distributed-ledger
              technology for selected use cases while retaining regulated
              account, compliance and customer-service functions.
            </p>
          </article>

          <article>
            <span>03</span>
            <h3>Risk and regulation</h3>
            <p>
              Market volatility, custody, cyber incidents, illicit-finance
              controls and consumer protection will shape how crypto-related
              services develop.
            </p>
          </article>

          <article>
            <span>04</span>
            <h3>Financial inclusion</h3>
            <p>
              Digital assets may broaden access for some users, but device
              access, connectivity, financial literacy, fees and local
              regulation can limit benefits.
            </p>
          </article>
        </div>
      )}

      <div className="tf-footer-note">
        <strong>Research note</strong>
        <p>
          This section is an educational comparison, not investment or legal
          advice. Characteristics differ across countries, institutions,
          payment systems, crypto-assets and blockchain networks. Verify
          current local rules before drawing regulatory conclusions.
        </p>
      </div>
    </section>
  );
}
