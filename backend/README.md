# CryptoFin Backend

## Overview

The CryptoFin backend is developed using Python and Flask. It provides application APIs, database connectivity, cryptocurrency market services, price forecasting, financial risk assessment, fraud analysis and user authentication.

## Technology Stack

- Python
- Flask
- Flask-CORS
- SQLAlchemy
- PyMySQL
- MySQL 8.0
- Python-dotenv
- Requests
- NumPy
- Pandas
- Scikit-learn

## Backend Structure

```text
backend/
├── app.py
├── auth_routes.py
├── database.py
├── forecast_service.py
├── fraud_report_service.py
├── fraud_repository.py
├── fraud_service.py
├── market_history_service.py
├── market_repository.py
├── market_service.py
└── risk_service.py
```

## Installation

Run the following commands from the project root.

### 1. Create a virtual environment

```bash
python -m venv .venv
```

### 2. Activate the environment

Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
```

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

## Database Configuration

CryptoFin uses MySQL with SQLAlchemy and the PyMySQL driver.

Create a file named `.env` inside the backend directory:

`backend/.env`

Add the following configuration, replacing the placeholders with your own local MySQL settings:

```env
DB_HOST=localhost
DB_PORT=3306
DB_NAME=cryptofin_db
DB_USER=your_mysql_username
DB_PASSWORD=your_mysql_password
```

The backend loads this file using Python-dotenv.

**Security:** Never commit `backend/.env` or publish database credentials.

## Database Setup

Follow the instructions in [`../database/README.md`](../database/README.md).

The database schema is available in [`../database/schema.sql`](../database/schema.sql).

## Running the Backend

From the project root:

```powershell
cd backend
python app.py
```

The local Flask server is expected at:

```text
http://127.0.0.1:5000
```

## Database Connection

The database module creates a reusable SQLAlchemy engine using:

- MySQL connection through PyMySQL
- UTF-8 MB4 character encoding
- Connection health checks using `pool_pre_ping`
- Connection recycling using `pool_recycle`

The `test_database_connection()` function checks the active database connection and retrieves the MySQL server version.

## Backend Responsibilities

- Application health monitoring
- Database connectivity
- Cryptocurrency market data management
- Historical market data services
- Price forecasting
- Risk assessment
- Fraud analysis and reporting
- User authentication

## Important Notes

- Configure all environment variables before running the backend.
- Ensure MySQL Server is running.
- Ensure the `cryptofin_db` database and its schema are available.
- Keep all credentials in local environment files.
- Do not publish private keys, passwords or application secrets.