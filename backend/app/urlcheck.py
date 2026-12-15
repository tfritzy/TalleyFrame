import ipaddress
import socket
from urllib.parse import urlparse

from .config import get_settings

ALLOWED_SCHEMES = {"rtsp", "rtsps", "rtmp", "rtmps", "http", "https"}


class UnsafeUrl(Exception):
    pass


def _is_public(address: str) -> bool:
    ip = ipaddress.ip_address(address)
    return not (
        ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast
        or ip.is_reserved or ip.is_unspecified
        or (isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None and not _is_public(str(ip.ipv4_mapped)))
    )


def check_stream_url(url: str) -> str:
    url = url.strip()
    if len(url) > 2048:
        raise UnsafeUrl("That link is too long.")
    parsed = urlparse(url)
    if parsed.scheme.lower() not in ALLOWED_SCHEMES:
        raise UnsafeUrl("Stream links must start with rtsp://, rtmp://, http:// or https://.")
    host = parsed.hostname
    if not host:
        raise UnsafeUrl("That link has no host name.")
    if get_settings().allow_private_stream_hosts:
        return url
    try:
        infos = socket.getaddrinfo(host, parsed.port or None, proto=socket.IPPROTO_TCP)
    except socket.gaierror as error:
        raise UnsafeUrl("We couldn't find that host.") from error
    addresses = {info[4][0] for info in infos}
    if not addresses or not all(_is_public(address) for address in addresses):
        raise UnsafeUrl("Streams must come from a public address.")
    return url
