import json
import os
import sys

PUBLIC = {"APP_ENV", "PUBLIC_URL", "API_ORIGIN", "MODAL_APP", "MODAL_GPU", "MODAL_MAX_CONTAINERS", "EMAIL_FROM", "R2_BUCKET"}
WANTED = PUBLIC | {"MODAL_TOKEN_ID", "MODAL_TOKEN_SECRET", "SECRET_KEY"}


def main() -> None:
    data = json.load(open(sys.argv[1]))
    if isinstance(data, list):
        data = {item["name"]: item["value"] for item in data}
    out = os.environ["GITHUB_ENV"]
    with open(out, "a") as env:
        for key in sorted(WANTED):
            value = data.get(key)
            if value is None or "\n" in str(value):
                continue
            if key not in PUBLIC:
                print(f"::add-mask::{value}")
            env.write(f"{key}={value}\n")
    missing = [k for k in ("MODAL_TOKEN_ID", "MODAL_TOKEN_SECRET", "PUBLIC_URL") if not data.get(k)]
    if missing:
        print(f"::error::Missing Railway variables: {', '.join(missing)}")
        sys.exit(1)


main()
