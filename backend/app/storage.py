import gzip
import hashlib
import hmac
import json
import shutil
import time
from pathlib import Path
from urllib.parse import quote

from .config import Settings, get_settings


class Storage:
    def presign_put(self, key: str, content_type: str, expires: int = 3600) -> dict:
        raise NotImplementedError

    def presign_get(self, key: str, expires: int = 3600, download_name: str | None = None) -> str:
        raise NotImplementedError

    def size(self, key: str) -> int | None:
        raise NotImplementedError

    def download(self, key: str, path: Path) -> None:
        raise NotImplementedError

    def upload(self, path: Path, key: str, content_type: str, content_encoding: str | None = None) -> None:
        raise NotImplementedError

    def delete(self, key: str) -> None:
        raise NotImplementedError

    def put_json_gz(self, key: str, data: dict, scratch: Path) -> None:
        scratch.write_bytes(gzip.compress(json.dumps(data, separators=(",", ":")).encode(), compresslevel=6))
        self.upload(scratch, key, "application/json", content_encoding="gzip")


def _sign(secret: str, *parts: str) -> str:
    message = "|".join(parts).encode()
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()


class LocalStorage(Storage):
    def __init__(self, settings: Settings):
        self.root = settings.storage_dir
        self.secret = settings.local_storage_secret
        self.base = settings.public_base_url

    def path(self, key: str) -> Path:
        candidate = (self.root / key).resolve()
        if self.root.resolve() not in candidate.parents:
            raise ValueError("Invalid key")
        return candidate

    def _url(self, method: str, key: str, expires: int, extra: str = "") -> str:
        deadline = str(int(time.time()) + expires)
        signature = _sign(self.secret, method, key, deadline, extra)
        query = f"expires={deadline}&sig={signature}"
        if extra:
            query += f"&name={quote(extra)}"
        return f"{self.base}/api/storage/{quote(key)}?{query}"

    def verify(self, method: str, key: str, expires: str, signature: str, extra: str = "") -> bool:
        if not expires.isdigit() or int(expires) < time.time():
            return False
        return hmac.compare_digest(_sign(self.secret, method, key, expires, extra), signature)

    def presign_put(self, key: str, content_type: str, expires: int = 3600) -> dict:
        return {"url": self._url("PUT", key, expires), "headers": {"Content-Type": content_type}}

    def presign_get(self, key: str, expires: int = 3600, download_name: str | None = None) -> str:
        return self._url("GET", key, expires, download_name or "")

    def size(self, key: str) -> int | None:
        path = self.path(key)
        return path.stat().st_size if path.exists() else None

    def download(self, key: str, path: Path) -> None:
        shutil.copyfile(self.path(key), path)

    def upload(self, path: Path, key: str, content_type: str, content_encoding: str | None = None) -> None:
        target = self.path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target)
        if content_encoding:
            target.with_name(target.name + ".encoding").write_text(content_encoding)

    def delete(self, key: str) -> None:
        target = self.path(key)
        target.unlink(missing_ok=True)
        target.with_name(target.name + ".encoding").unlink(missing_ok=True)


class S3Storage(Storage):
    def __init__(self, settings: Settings):
        import boto3
        from botocore.config import Config

        self.bucket = settings.s3_bucket
        self.client = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint_url or None,
            aws_access_key_id=settings.s3_access_key_id,
            aws_secret_access_key=settings.s3_secret_access_key,
            region_name=settings.s3_region,
            config=Config(signature_version="s3v4", retries={"max_attempts": 5, "mode": "standard"}),
        )

    def presign_put(self, key: str, content_type: str, expires: int = 3600) -> dict:
        url = self.client.generate_presigned_url(
            "put_object", Params={"Bucket": self.bucket, "Key": key, "ContentType": content_type}, ExpiresIn=expires
        )
        return {"url": url, "headers": {"Content-Type": content_type}}

    def presign_get(self, key: str, expires: int = 3600, download_name: str | None = None) -> str:
        params = {"Bucket": self.bucket, "Key": key}
        if download_name:
            params["ResponseContentDisposition"] = f'attachment; filename="{download_name}"'
        return self.client.generate_presigned_url("get_object", Params=params, ExpiresIn=expires)

    def size(self, key: str) -> int | None:
        from botocore.exceptions import ClientError

        try:
            return int(self.client.head_object(Bucket=self.bucket, Key=key)["ContentLength"])
        except ClientError:
            return None

    def download(self, key: str, path: Path) -> None:
        self.client.download_file(self.bucket, key, str(path))

    def upload(self, path: Path, key: str, content_type: str, content_encoding: str | None = None) -> None:
        extra = {"ContentType": content_type}
        if content_encoding:
            extra["ContentEncoding"] = content_encoding
        self.client.upload_file(str(path), self.bucket, key, ExtraArgs=extra)

    def delete(self, key: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=key)


_storage: Storage | None = None


def get_storage() -> Storage:
    global _storage
    if _storage is None:
        settings = get_settings()
        _storage = S3Storage(settings) if settings.storage_backend == "s3" else LocalStorage(settings)
    return _storage


def reset_storage() -> None:
    global _storage
    _storage = None
