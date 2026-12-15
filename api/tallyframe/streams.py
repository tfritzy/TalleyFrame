import ipaddress
import socket
from urllib.parse import urlparse

ALLOWED_SCHEMES = {"http", "https", "rtsp", "rtmp", "rtmps"}


class StreamUrlError(ValueError):
    pass


def _is_public(address: str) -> bool:
    ip = ipaddress.ip_address(address)
    return not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_stream_url(raw: str, resolve: bool = True) -> str:
    url = raw.strip()
    if len(url) > 2000:
        raise StreamUrlError("That URL is too long.")
    parsed = urlparse(url)
    if parsed.scheme.lower() not in ALLOWED_SCHEMES:
        raise StreamUrlError("Use an http(s), RTSP or RTMP stream URL.")
    host = parsed.hostname
    if not host:
        raise StreamUrlError("That URL has no host.")
    if host.lower() in ("localhost",) or host.lower().endswith((".local", ".internal")):
        raise StreamUrlError("That stream isn't reachable from the internet.")
    if resolve:
        try:
            infos = socket.getaddrinfo(host, parsed.port or None, proto=socket.IPPROTO_TCP)
        except socket.gaierror as exc:
            raise StreamUrlError("We couldn't find that host.") from exc
        for info in infos:
            if not _is_public(str(info[4][0])):
                raise StreamUrlError("That stream isn't reachable from the internet.")
    else:
        try:
            if not _is_public(host):
                raise StreamUrlError("That stream isn't reachable from the internet.")
        except ValueError:
            pass
    return url
