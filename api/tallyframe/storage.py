import time
from functools import lru_cache
from pathlib import Path
from typing import Protocol
from urllib.parse import quote, urlencode

from .config import get_settings
from .security import sign

URL_TTL_SECONDS = 6 * 60 * 60
UPLOAD_TTL_SECONDS = 2 * 60 * 60


class Storage(Protocol):
    def upload_url(self, key: str, content_type: str) -> str: ...
    def download_url(self, key: str, filename: str | None = None) -> str: ...
    def put_file(self, key: str, path: Path, content_type: str) -> None: ...
    def put_bytes(self, key: str, data: bytes, content_type: str, encoding: str | None = None) -> None: ...
    def get_file(self, key: str, path: Path) -> None: ...
    def get_bytes(self, key: str) -> bytes: ...
    def size(self, key: str) -> int | None: ...
    def delete_prefix(self, prefix: str) -> None: ...


class R2Storage:
    def __init__(self) -> None:
        import boto3
        from botocore.config import Config

        s = get_settings()
        self.bucket = s.r2_bucket
        self.client = boto3.client(
            "s3",
            endpoint_url=f"https://{s.r2_account_id}.r2.cloudflarestorage.com",
            aws_access_key_id=s.r2_access_key_id,
            aws_secret_access_key=s.r2_secret_access_key,
            region_name="auto",
            config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
        )

    def upload_url(self, key: str, content_type: str) -> str:
        return self.client.generate_presigned_url(
            "put_object",
            Params={"Bucket": self.bucket, "Key": key, "ContentType": content_type},
            ExpiresIn=UPLOAD_TTL_SECONDS,
        )

    def download_url(self, key: str, filename: str | None = None) -> str:
        params: dict[str, str] = {"Bucket": self.bucket, "Key": key}
        if filename:
            params["ResponseContentDisposition"] = f"attachment; filename=\"{filename}\""
        return self.client.generate_presigned_url("get_object", Params=params, ExpiresIn=URL_TTL_SECONDS)

    def put_file(self, key: str, path: Path, content_type: str) -> None:
        self.client.upload_file(str(path), self.bucket, key, ExtraArgs={"ContentType": content_type})

    def put_bytes(self, key: str, data: bytes, content_type: str, encoding: str | None = None) -> None:
        extra: dict[str, str] = {}
        if encoding:
            extra["ContentEncoding"] = encoding
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=content_type, **extra)

    def get_file(self, key: str, path: Path) -> None:
        self.client.download_file(self.bucket, key, str(path))

    def get_bytes(self, key: str) -> bytes:
        return self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def size(self, key: str) -> int | None:
        try:
            return int(self.client.head_object(Bucket=self.bucket, Key=key)["ContentLength"])
        except self.client.exceptions.ClientError:
            return None

    def delete_prefix(self, prefix: str) -> None:
        paginator = self.client.get_paginator("list_objects_v2")
        for page in paginator.paginate(Bucket=self.bucket, Prefix=prefix):
            objects = [{"Key": o["Key"]} for o in page.get("Contents", [])]
            if objects:
                self.client.delete_objects(Bucket=self.bucket, Delete={"Objects": objects})


class LocalStorage:
    def __init__(self, root: str) -> None:
        self.root = Path(root).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def path(self, key: str) -> Path:
        target = (self.root / key).resolve()
        if self.root not in target.parents:
            raise ValueError("Invalid storage key")
        return target

    def _signed(self, action: str, key: str, ttl: int, extra: dict[str, str] | None = None) -> str:
        expires = str(int(time.time()) + ttl)
        query = {"exp": expires, "sig": sign(f"{action}:{key}:{expires}")}
        if extra:
            query.update(extra)
        base = get_settings().public_url
        return f"{base}/api/v1/_local/{action}/{quote(key)}?{urlencode(query)}"

    def upload_url(self, key: str, content_type: str) -> str:
        return self._signed("put", key, UPLOAD_TTL_SECONDS)

    def download_url(self, key: str, filename: str | None = None) -> str:
        return self._signed("get", key, URL_TTL_SECONDS, {"filename": filename} if filename else None)

    def put_file(self, key: str, path: Path, content_type: str) -> None:
        target = self.path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(path.read_bytes())

    def put_bytes(self, key: str, data: bytes, content_type: str, encoding: str | None = None) -> None:
        target = self.path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def get_file(self, key: str, path: Path) -> None:
        path.write_bytes(self.path(key).read_bytes())

    def get_bytes(self, key: str) -> bytes:
        return self.path(key).read_bytes()

    def size(self, key: str) -> int | None:
        target = self.path(key)
        return target.stat().st_size if target.exists() else None

    def delete_prefix(self, prefix: str) -> None:
        base = self.path(prefix.rstrip("/"))
        if base.is_dir():
            for child in sorted(base.rglob("*"), reverse=True):
                if child.is_dir():
                    child.rmdir()
                else:
                    child.unlink()
            base.rmdir()
        elif base.exists():
            base.unlink()


@lru_cache
def get_storage() -> Storage:
    settings = get_settings()
    if settings.storage_backend == "local":
        return LocalStorage(settings.local_storage_dir)
    return R2Storage()


def upload_key(upload_id: str, filename: str) -> str:
    ext = Path(filename).suffix.lower()[:8]
    safe_ext = ext if ext.replace(".", "").isalnum() else ""
    return f"uploads/{upload_id}/source{safe_ext}"


def job_prefix(job_id: str) -> str:
    return f"jobs/{job_id}/"
