
import time
from datetime import datetime

import requests


SYNC_URL = "http://127.0.0.1:5000/api/market/sync"
SYNC_INTERVAL_SECONDS = 300
REQUEST_TIMEOUT_SECONDS = 45


def synchronize_market_data():
    timestamp = datetime.now().astimezone().isoformat(
        timespec="seconds"
    )

    print(f"\n[{timestamp}] Starting market-data synchronization...")

    try:
        response = requests.post(
            SYNC_URL,
            timeout=REQUEST_TIMEOUT_SECONDS
        )
        response.raise_for_status()

        result = response.json()

        if result.get("status") == "success":
            database_result = result.get("database", {})

            print("Synchronization successful.")
            print("Records saved:", database_result.get("saved_count", 0))
            print("Records skipped:", database_result.get("skipped_count", 0))
            print("Data source:", database_result.get("source", "Unknown"))
        else:
            print("Synchronization unsuccessful:")
            print(result)

    except requests.exceptions.Timeout:
        print("Request timed out. Will retry in the next cycle.")

    except requests.exceptions.ConnectionError:
        print("Backend unavailable. Will retry in the next cycle.")

    except requests.exceptions.RequestException as error:
        print("Synchronization failed:", error)

    except ValueError:
        print("Backend returned invalid JSON.")


def main():
    print("=" * 55)
    print("             CRYPTOFIN MARKET SCHEDULER")
    print("=" * 55)
    print("Synchronization interval: 5 minutes")
    print("Target:", SYNC_URL)
    print("Press CTRL+C to stop.")
    print("=" * 55)

    try:
        while True:
            synchronize_market_data()
            print("\nNext synchronization in 5 minutes.")
            time.sleep(SYNC_INTERVAL_SECONDS)

    except KeyboardInterrupt:
        print("\nCryptoFin market scheduler stopped.")


if __name__ == "__main__":
    main()
