import logging

import httpx

from .config import get_settings

log = logging.getLogger("tallyframe.email")


class EmailNotConfigured(Exception):
    pass


def send_email(to: str, subject: str, text: str, html: str) -> None:
    settings = get_settings()
    if not settings.email_enabled:
        if settings.is_production:
            raise EmailNotConfigured()
        log.warning("Email is not configured. Message for %s: %s\n%s", to, subject, text)
        return
    response = httpx.post(
        "https://api.resend.com/emails",
        headers={"Authorization": f"Bearer {settings.resend_api_key}"},
        json={"from": settings.email_from, "to": [to], "subject": subject, "text": text, "html": html},
        timeout=15,
    )
    response.raise_for_status()


def button(link: str, label: str) -> str:
    return (
        f"<p><a href=\"{link}\" style=\"display:inline-block;padding:10px 18px;background:#4f46e5;color:#fff;"
        f"border-radius:8px;text-decoration:none\">{label}</a></p>"
    )


def send_login_email(to: str, link: str) -> None:
    settings = get_settings()
    subject = f"Your {settings.app_name} sign-in link"
    text = (
        f"Use this link to sign in to {settings.app_name}:\n\n{link}\n\n"
        "It works once and expires in 20 minutes. If you didn't ask for it, you can ignore this email."
    )
    html = (
        f"<p>Use this link to sign in to {settings.app_name}:</p>"
        + button(link, "Sign in")
        + "<p style=\"color:#666\">It works once and expires in 20 minutes. "
        "If you didn't ask for it, you can ignore this email.</p>"
    )
    send_email(to, subject, text, html)
