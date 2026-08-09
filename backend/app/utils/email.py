import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from app.core.config import settings


def send_email(to_email: str, subject: str, body: str) -> bool:
    msg = MIMEMultipart()
    msg["From"] = settings.smtp_user
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.attach(MIMEText(body, "plain"))

    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=settings.smtp_timeout_seconds) as server:
        server.starttls()
        server.login(settings.smtp_user, settings.smtp_password)
        server.send_message(msg)
    return True


def send_login_otp(to_email: str, code: str) -> bool:
    return send_email(
        to_email,
        "رمز تسجيل الدخول - برق غيث",
        f"رمز تسجيل الدخول الخاص بك هو: {code}\n\n"
        f"ينتهي الرمز خلال {settings.otp_expire_seconds // 60} دقائق. "
        "لا تشارك هذا الرمز مع أي شخص.",
    )
