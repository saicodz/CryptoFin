
# CryptoFin

### AI-Driven Cryptocurrency Intelligence and Financial Risk Assessment Platform

**CryptoFin** is an AI-driven cryptocurrency intelligence platform developed as an individual final-year B.Tech Computer Science and Engineering project. It explores cryptocurrency market behaviour and its implications for the financial industry through market analysis, risk assessment, price forecasting and fraud analysis.

## Project Overview

The platform combines a React-based frontend, Python Flask backend and MySQL database to provide an integrated environment for cryptocurrency market monitoring and financial analysis.

## Key Features

- **Cryptocurrency Market Dashboard:** Monitor cryptocurrency market prices and market information.
- **Historical Market Analysis:** View historical price charts across supported time periods.
- **Risk Assessment:** Evaluate cryptocurrency-related financial risk.
- **Price Forecasting:** Generate cryptocurrency price forecasts.
- **Fraud Detection and Analysis:** Analyse potentially fraudulent cryptocurrency-related activity.
- **Traditional Finance Comparison:** Explore differences between cryptocurrency and traditional financial systems.
- **User Authentication:** Registration, login and user account management.
- **Watchlist:** Maintain a personalised cryptocurrency watchlist.

## Application Screenshots

### 1. Cryptocurrency Dashboard

![CryptoFin Dashboard](docs/screenshots/dashboard.png)

### 2. Historical Market Analysis

![Historical Market Analysis](docs/screenshots/historical-market.png)

### 3. Risk Assessment

![Risk Assessment](docs/screenshots/risk-assessment.png)

### 4. Price Forecasting

![Price Forecasting](docs/screenshots/price-forecasting.png)

### 5. Fraud Detection and Analysis

![Fraud Detection](docs/screenshots/fraud-detection.png)

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React.js, Vite |
| Backend | Python, Flask |
| Database | MySQL 8.0 |
| Market Data | CoinGecko API |
| Machine Learning | Python-based ML components |
| Version Control | Git and GitHub |

## Project Structure

```text
CryptoFin/
│
├── backend/
│   ├── app.py
│   ├── auth_routes.py
│   ├── database.py
│   ├── forecast_service.py
│   ├── fraud_report_service.py
│   ├── fraud_repository.py
│   ├── fraud_service.py
│   ├── market_history_service.py
│   ├── market_repository.py
│   ├── market_service.py
│   └── risk_service.py
│
├── frontend/
│   ├── public/
│   └── src/
│       ├── App.jsx
│       ├── AuthGate.jsx
│       ├── FraudDetection.jsx
│       ├── PriceForecasting.jsx
│       ├── RiskAssessment.jsx
│       └── TraditionalFinanceComparison.jsx
│
├── database/
│   ├── README.md
│   └── schema.sql
│
├── docs/
│   └── screenshots/
│       ├── dashboard.png
│       ├── historical-market.png
│       ├── risk-assessment.png
│       ├── price-forecasting.png
│       └── fraud-detection.png
│
├── scripts/
│   └── market_data_scheduler.py
│
├── requirements.txt
├── README.md
└── .gitignore
```

## Core Modules

1. Cryptocurrency Market Monitoring
2. Historical Price Analysis
3. Cryptocurrency Risk Assessment
4. Price Forecasting
5. Fraud Detection and Analysis
6. Traditional Finance Comparison
7. User Authentication and Watchlist Management

## Installation and Setup

### Prerequisites

- Python 3.10 or later
- Node.js and npm
- MySQL Server 8.0
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/saicodz/CryptoFin.git
cd CryptoFin
```

### 2. Backend Setup

Create a Python virtual environment:

```bash
python -m venv .venv
```

Activate it using Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
```

Install Python dependencies:

```bash
pip install -r requirements.txt
```

Configure the database connection and application environment variables in a local `backend/.env` file. Refer to the [Backend Setup Guide](backend/README.md).

Never commit your `.env` file or credentials.

Start the Flask backend:

```bash
cd backend
python app.py
```

The backend runs at:

```text
http://127.0.0.1:5000
```

### 3. Frontend Setup

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the local development URL displayed by Vite in your browser.

### 4. Database Setup

Create the MySQL database and configure the connection using the instructions in:

- [Database Documentation](database/README.md)
- [Database Schema](database/schema.sql)

## API Modules

The backend provides API functionality for:

- Application and database health checks
- Cryptocurrency market prices and synchronisation
- Historical market data
- Risk assessment and assessment history
- Price forecasting and forecast history
- Fraud analysis, history and reports
- User registration, authentication and account management

## Database

CryptoFin uses MySQL 8.0. The project database is named `cryptofin_db`.

The database includes tables for:

1. `users`
2. `cryptocurrencies`
3. `market_data`
4. `watchlists`
5. `risk_assessments`
6. `price_predictions`
7. `fraud_analyses`
8. `audit_logs`
9. `generated_reports`

The repository includes the database schema and setup documentation. The schema contains table definitions, not exported user records.

## Research Project

**Research Title:**

*AI-Driven Cryptocurrency Intelligence: An Integrated Framework for Market Prediction and Financial Risk Assessment*

**Institution:** Chhatrapati Shivaji Maharaj University, Navi Mumbai, Maharashtra, India

**Department:** Computer Science and Engineering

## Code Availability

The complete project source code is publicly available on GitHub:

[CryptoFin GitHub Repository](https://github.com/saicodz/CryptoFin)

## Future Scope

- Enhanced machine learning-based forecasting.
- Improved financial risk modelling.
- Advanced cryptocurrency fraud analysis.
- Additional cryptocurrency market indicators.
- Further evaluation using larger historical datasets.

## Documentation

- [Backend Setup Guide](backend/README.md)
- [Database Documentation](database/README.md)
- [Database Schema](database/schema.sql)
- [Python Dependencies](requirements.txt)

## Disclaimer

CryptoFin is an academic and research project. Its forecasts and risk assessments are for educational and research purposes only and should not be considered financial or investment advice.
