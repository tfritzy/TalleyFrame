import os
from urllib.parse import urlparse

import boto3


def main() -> None:
    origin = os.environ["PUBLIC_URL"].rstrip("/")
    host = urlparse(origin).hostname or ""
    origins = [origin]
    if host and not host.startswith("www."):
        origins.append(f"{urlparse(origin).scheme}://www.{host}")
    client = boto3.client(
        "s3",
        endpoint_url=f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        region_name="auto",
    )
    client.put_bucket_cors(
        Bucket=os.environ["R2_BUCKET"],
        CORSConfiguration={
            "CORSRules": [
                {
                    "AllowedOrigins": origins,
                    "AllowedMethods": ["GET", "HEAD", "PUT"],
                    "AllowedHeaders": ["*"],
                    "ExposeHeaders": ["ETag", "Content-Length", "Content-Range"],
                    "MaxAgeSeconds": 3600,
                }
            ]
        },
    )
    print(f"CORS set on {os.environ['R2_BUCKET']} for {', '.join(origins)}")


if __name__ == "__main__":
    main()
