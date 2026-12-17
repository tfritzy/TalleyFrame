import json
import os
import sys
import uuid

REQUIRED = [
    "PUBLIC_URL",
    "SECRET_KEY",
    "WORKER_DATABASE_URL",
    "API_ORIGIN",
    "R2_ACCOUNT_ID",
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
    "R2_BUCKET",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "STRIPE_PRICE_STARTER",
    "STRIPE_PRICE_PRO",
    "RESEND_API_KEY",
    "EMAIL_FROM",
    "MODAL_TOKEN_ID",
    "MODAL_TOKEN_SECRET",
]
OPTIONAL = ["CONTACT_EMAIL", "MODAL_APP", "PROXY_SECRET"]
SECRET = {
    "SECRET_KEY",
    "WORKER_DATABASE_URL",
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "RESEND_API_KEY",
    "MODAL_TOKEN_ID",
    "MODAL_TOKEN_SECRET",
    "PROXY_SECRET",
}


def parse(raw: str) -> dict[str, str]:
    data = json.loads(raw)
    if isinstance(data, dict) and isinstance(data.get("variables"), (dict, list)):
        data = data["variables"]
    if isinstance(data, list):
        return {str(item["name"]): str(item.get("value") or "") for item in data}
    return {str(key): "" if value is None else str(value) for key, value in data.items()}


def main(path: str, env_file: str) -> int:
    with open(path) as handle:
        values = parse(handle.read())
    missing = [name for name in REQUIRED if not values.get(name)]
    for name in missing:
        print(f"::error::Missing variable {name} on the Railway api service")
    if missing:
        return 1
    with open(env_file, "a") as out:
        for name in REQUIRED + OPTIONAL:
            value = values.get(name, "")
            if name == "MODAL_APP" and not value:
                value = "tallyframe"
            if name in SECRET:
                for line in value.splitlines() or [value]:
                    if line:
                        print(f"::add-mask::{line}")
            delimiter = f"EOF_{uuid.uuid4().hex}"
            out.write(f"{name}<<{delimiter}\n{value}\n{delimiter}\n")
    print(f"Read {len(REQUIRED)} settings from Railway")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], os.environ["GITHUB_ENV"]))
