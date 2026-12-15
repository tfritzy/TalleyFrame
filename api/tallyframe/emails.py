import html
import json
import logging
from datetime import datetime, timezone
from pathlib import Path

import httpx

from .config import get_settings

log = logging.getLogger("tallyframe.email")

OUTBOX: list[dict[str, str]] = []


def _layout(title: str, body_html: str) -> str:
    return f"""<!doctype html>
<html><body style="margin:0;padding:24px;background:#f5f5f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1c1917">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e7e5e4;border-radius:8px;padding:28px">
<p style="margin:0 0 20px;font-weight:600;font-size:15px">Tallyframe</p>
<h1 style="margin:0 0 12px;font-size:20px">{html.escape(title)}</h1>
{body_html}
</div></body></html>"""


def _button(url: str, label: str) -> str:
    safe = html.escape(url, quote=True)
    return (
        f'<p style="margin:24px 0"><a href="{safe}" style="background:#1d4ed8;color:#ffffff;'
        f'padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:600">{html.escape(label)}</a></p>'
        f'<p style="font-size:13px;color:#57534e">Or paste this link into your browser:<br>{safe}</p>'
    )


def send(to: str, subject: str, text: str, html_body: str) -> None:
    settings = get_settings()
    message = {"to": to, "subject": subject, "text": text}
    if not settings.resend_api_key:
        OUTBOX.append(message)
        if settings.is_dev:
            path = Path(settings.local_storage_dir).parent / "outbox.jsonl"
            path.parent.mkdir(parents=True, exist_ok=True)
            entry = dict(message, sent_at=datetime.now(timezone.utc).isoformat())
            with path.open("a") as fh:
                fh.write(json.dumps(entry) + "\n")
            log.warning("Email to %s: %s\n%s", to, subject, text)
        return
    response = httpx.post(
        "https://api.resend.com/emails",
        headers={"Authorization": f"Bearer {settings.resend_api_key}"},
        json={"from": settings.email_from, "to": [to], "subject": subject, "text": text, "html": html_body},
        timeout=15,
    )
    response.raise_for_status()


def send_login_link(email: str, token: str) -> None:
    url = f"{get_settings().public_url}/auth/verify?token={token}"
    send(
        email,
        "Your Tallyframe sign-in link",
        f"Sign in to Tallyframe:\n\n{url}\n\nThis link works once and expires in 20 minutes. "
        "If you didn't ask for it, you can ignore this email.",
        _layout(
            "Sign in to Tallyframe",
            "<p>Use the button below to sign in. The link works once and expires in 20 minutes.</p>"
            + _button(url, "Sign in")
            + '<p style="font-size:13px;color:#57534e">If you didn\'t ask for this, you can ignore it.</p>',
        ),
    )


def send_results_ready(email: str, name: str, url: str, shareable: bool = True) -> None:
    note = "Keep this link private. Anyone with it can see the results." if shareable else ""
    send(
        email,
        f"Your counts are ready: {name}",
        f"Tallyframe finished counting {name}.\n\nView results:\n{url}\n" + (f"\n{note}\n" if note else ""),
        _layout(
            "Your counts are ready",
            f"<p>We finished counting <strong>{html.escape(name)}</strong>.</p>"
            + _button(url, "View results")
            + (f'<p style="font-size:13px;color:#57534e">{note}</p>' if note else ""),
        ),
    )


def send_job_failed(email: str, name: str, refunded: bool) -> None:
    refund_line = (
        "We've refunded your payment in full. It usually shows on your statement within 5 to 10 days."
        if refunded
        else "No minutes were taken from your balance."
    )
    send(
        email,
        f"We couldn't process {name}",
        f"Something went wrong while counting {name}, and we couldn't finish it.\n\n{refund_line}\n\n"
        "Reply to this email if it keeps happening.",
        _layout(
            "We couldn't process your video",
            f"<p>Something went wrong while counting <strong>{html.escape(name)}</strong>, and we couldn't finish it.</p>"
            f"<p>{html.escape(refund_line)}</p><p>Reply to this email if it keeps happening.</p>",
        ),
    )
