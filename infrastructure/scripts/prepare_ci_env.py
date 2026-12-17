
import os
import secrets
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def main() -> None:
    if os.environ.get("GITHUB_ACTIONS") != "true":
        raise SystemExit(
            "This script is restricted to GitHub Actions runners."
        )

    target = ROOT / ".env"

    if target.exists():
        raise SystemExit(
            "Refusing to overwrite an existing environment file."
        )

    template = (ROOT / ".env.example").read_text(
        encoding="utf-8"
    )

    password = os.environ["CI_POSTGRES_PASSWORD"]

    values = {
        "APP_ENV": "development",
        "NODE_ENV": "test",
        "POSTGRES_PASSWORD": password,
        "DATABASE_URL": (
            f"postgresql://fincore:{password}"
            "@127.0.0.1:5433/fincore"
        ),
        "REDIS_URL": "redis://127.0.0.1:6380/0",
        "JWT_ACCESS_SECRET": secrets.token_hex(48),
        "JWT_REFRESH_SECRET": secrets.token_hex(48),
        "INTERNAL_SERVICE_TOKEN": secrets.token_hex(48),
        "PAYMENT_WEBHOOK_SECRET": secrets.token_hex(48),
        "ANALYTICS_URL": "http://127.0.0.1:8100",
        "API_PROXY_TARGET": "http://127.0.0.1:4100",
        "APP_ORIGIN": "http://localhost:3100",
        "RUNNING_IN_DOCKER": "false",
        "SIMULATION_MODE": "true",
        "AI_ENABLED": "true",
        "AI_PROVIDER": "mock",
        "AI_EMBEDDING_PROVIDER": "mock",
        "PAYMENT_PROVIDER": "mock",
        "NOTIFICATION_PROVIDER": "mock",
        "AI_API_KEY": "",
        "STRIPE_SECRET_KEY": "",
        "STRIPE_WEBHOOK_SECRET": "",
        "DEMO_PASSWORD": secrets.token_hex(16),
    }

    for key in (
        "POSTGRES_PASSWORD",
        "DATABASE_URL",
        "JWT_ACCESS_SECRET",
        "JWT_REFRESH_SECRET",
        "INTERNAL_SERVICE_TOKEN",
        "PAYMENT_WEBHOOK_SECRET",
        "DEMO_PASSWORD",
    ):
        print(f"::add-mask::{values[key]}")

    lines = []

    for line in template.splitlines():
        if "=" in line and not line.startswith("#"):
            key = line.split("=", 1)[0].strip()

            if key in values:
                continue

        lines.append(line)

    for key, value in values.items():
        lines.append(f"{key}={value}")

    target.write_text(
        "\n".join(lines) + "\n",
        encoding="utf-8",
    )

    github_env = Path(os.environ["GITHUB_ENV"])

    with github_env.open("a", encoding="utf-8") as handle:
        for key, value in values.items():
            handle.write(f"{key}={value}\n")

    print("Temporary CI environment created.")
    print("Mock AI, payments and notifications enabled.")
    print("No production credentials required.")


if __name__ == "__main__":
    main()
