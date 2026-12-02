# CryptoFin Database Documentation

## Overview

CryptoFin uses MySQL 8.0 as its relational database management system. The database stores cryptocurrency information, market data, user accounts, watchlists, financial risk assessments, price predictions, fraud analyses, audit logs and generated reports.

**Database name:** `cryptofin_db`

## Database Tables

The database contains the following nine tables:

| Table | Purpose |
|---|---|
| `users` | Stores user account information and authentication-related data. |
| `cryptocurrencies` | Maintains cryptocurrency names, symbols and CoinGecko identifiers. |
| `market_data` | Stores cryptocurrency market information and historical data. |
| `watchlists` | Maintains users' cryptocurrency watchlists. |
| `risk_assessments` | Stores cryptocurrency financial risk assessment records. |
| `price_predictions` | Stores cryptocurrency price prediction records. |
| `fraud_analyses` | Stores cryptocurrency fraud analysis results. |
| `audit_logs` | Maintains application audit activity records. |
| `generated_reports` | Stores records related to generated application reports. |

## Database Schema

The file `schema.sql` contains the exported database structure, including table definitions, columns, indexes and foreign-key relationships.

It was exported without database records using MySQL's `--no-data` option.

## Database Setup

### 1. Install MySQL

Install MySQL Server 8.0 or a compatible version.

### 2. Create the database

Connect to MySQL and execute:

```sql
CREATE DATABASE cryptofin_db
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;
```

### 3. Import the schema

From the project root, execute:

```bash
mysql -u root -p cryptofin_db < database/schema.sql
```

Enter your MySQL password when prompted.

### 4. Configure the backend

Configure the database connection using the environment variables expected by the backend application.

Keep credentials and secret keys in a local `.env` file. Never upload that file to GitHub.

### 5. Verify the tables

Execute:

```sql
USE cryptofin_db;
SHOW TABLES;
```

The database should contain the nine tables documented above.

## Security Notes

- Password-related information should be stored as password hashes.
- Database credentials must not be committed to version control.
- The published schema contains table structure only, not application records.
- Production deployments should use restricted database accounts rather than root access.

## Schema File

See [`schema.sql`](schema.sql) for the exported MySQL database structure.