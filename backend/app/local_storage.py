from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse

from .storage import LocalStorage, get_storage

router = APIRouter(prefix="/api/storage", include_in_schema=False)

MAX_LOCAL_UPLOAD = 6 * 1024 * 1024 * 1024


def _local() -> LocalStorage:
    storage = get_storage()
    if not isinstance(storage, LocalStorage):
        raise HTTPException(status_code=404, detail="Not found.")
    return storage


@router.put("/{key:path}")
async def put_object(key: str, expires: str, sig: str, request: Request) -> dict:
    storage = _local()
    if not storage.verify("PUT", key, expires, sig):
        raise HTTPException(status_code=403, detail="This upload link is invalid or expired.")
    target = storage.path(key)
    target.parent.mkdir(parents=True, exist_ok=True)
    written = 0
    partial = target.with_name(target.name + ".part")
    with partial.open("wb") as output:
        async for chunk in request.stream():
            written += len(chunk)
            if written > MAX_LOCAL_UPLOAD:
                partial.unlink(missing_ok=True)
                raise HTTPException(status_code=413, detail="File too large.")
            output.write(chunk)
    partial.replace(target)
    return {"ok": True}


@router.get("/{key:path}")
def get_object(key: str, expires: str, sig: str, name: str = "") -> FileResponse:
    storage = _local()
    if not storage.verify("GET", key, expires, sig, name):
        raise HTTPException(status_code=403, detail="This link is invalid or expired.")
    path = storage.path(key)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Not found.")
    headers = {"Cache-Control": "private, max-age=3600"}
    encoding = path.with_name(path.name + ".encoding")
    if encoding.exists():
        headers["Content-Encoding"] = encoding.read_text().strip()
    media_type = {".mp4": "video/mp4", ".jpg": "image/jpeg", ".gz": "application/json"}.get(Path(key).suffix)
    return FileResponse(
        path, media_type=media_type, headers=headers, filename=name or None,
        content_disposition_type="attachment" if name else "inline",
    )
