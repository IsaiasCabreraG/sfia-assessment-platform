"""Correo de invitación a una ejecución: mensaje con estilo y envío por SMTP.

Sin `SMTP_HOST` no se envía nada: el mensaje se arma igual y se devuelve para mostrarlo (envío simulado).
Variables (en `.env`): SMTP_HOST, SMTP_PORT (587), SMTP_USER, SMTP_PASSWORD, MAIL_FROM (p. ej. «Evaluaciones SFIA <no-reply@dominio.cl>»),
POSTULANTE_URL (portal del postulante; el link lleva el token), SMTP_STARTTLS=0 para un servidor local sin TLS.
"""
import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, parseaddr
from html import escape
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

ZONA = ZoneInfo("America/Santiago")


def link_de(token: str) -> str:
    base = os.getenv("POSTULANTE_URL", "http://localhost:5174/")
    return f"{base}{'&' if '?' in base else '?'}{urlencode({'token': token})}"


def _fecha(d) -> str:
    return d.astimezone(ZONA).strftime("%d-%m-%Y %H:%M")


def armar(email: str, token: str, ejecucion: dict) -> dict:
    """Asunto, HTML y texto plano de la invitación. El link lleva el token personal del invitado."""
    link = link_de(token)
    nombre = escape(ejecucion["name"])
    evaluacion = escape(ejecucion["evaluation_name"])
    asunto = f"Invitación a rendir «{ejecucion['name']}»"
    html = f"""<!DOCTYPE html>
<html lang="es"><body style="margin:0;padding:24px;background:#f2f4f8;font-family:Segoe UI,Arial,sans-serif;color:#1c2330">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(20,24,30,.12)">
<tr><td style="background:#1f5fbf;padding:22px 28px;color:#ffffff;font-size:20px;font-weight:700">Evaluación técnica</td></tr>
<tr><td style="padding:28px">
<p style="margin:0 0 12px;font-size:16px">Hola,</p>
<p style="margin:0 0 18px;font-size:16px;line-height:1.5">Fuiste invitado a rendir <strong>{evaluacion}</strong> en la ejecución <strong>{nombre}</strong>.</p>
<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 22px;background:#f6f8fc;border-radius:8px;width:100%"><tr><td style="padding:14px 18px;font-size:15px;line-height:1.7">
<strong>Disponible desde:</strong> {_fecha(ejecucion['starts_at'])}<br><strong>Hasta:</strong> {_fecha(ejecucion['ends_at'])}<br><strong>Duración:</strong> {ejecucion['duration_minutes']} minutos</td></tr></table>
<p style="margin:0 0 24px;text-align:center"><a href="{escape(link)}" style="display:inline-block;background:#1f5fbf;color:#ffffff;text-decoration:none;font-size:16px;font-weight:700;padding:14px 32px;border-radius:8px">Comenzar la evaluación</a></p>
<p style="margin:0 0 6px;font-size:13px;color:#566">Si el botón no funciona, copia este link en tu navegador:</p>
<p style="margin:0 0 18px;font-size:13px;word-break:break-all"><a href="{escape(link)}" style="color:#1f5fbf">{escape(link)}</a></p>
<p style="margin:0;font-size:13px;color:#566">El link es personal: no lo compartas. Cuando lo abras comienza tu registro y, al empezar, corre el tiempo.</p>
</td></tr>
<tr><td style="padding:14px 28px;background:#f6f8fc;font-size:12px;color:#778">Este mensaje se envió automáticamente a {escape(email)}. Por favor no respondas este correo.</td></tr>
</table></td></tr></table></body></html>"""
    texto = (f"Hola,\n\nFuiste invitado a rendir «{ejecucion['evaluation_name']}» (ejecución «{ejecucion['name']}»).\n"
             f"Disponible desde {_fecha(ejecucion['starts_at'])} hasta {_fecha(ejecucion['ends_at'])}. Duración: {ejecucion['duration_minutes']} minutos.\n\n"
             f"Tu link personal (no lo compartas):\n{link}\n\nMensaje automático: no respondas este correo.\n")
    return {"subject": asunto, "html": html, "text": texto}


def enviar(email: str, mensaje: dict) -> dict:
    """Envía el mensaje por SMTP. Devuelve {sent, error}: sin SMTP configurado `sent` es falso y no hay error (simulado)."""
    host = os.getenv("SMTP_HOST", "").strip()
    if not host:
        return {"sent": False, "error": None}
    origen = os.getenv("MAIL_FROM", "").strip() or os.getenv("SMTP_USER", "")
    msg = EmailMessage()
    msg["Subject"], msg["From"], msg["To"] = mensaje["subject"], origen, email
    msg["Reply-To"] = formataddr(("No responder", parseaddr(origen)[1]))
    msg.set_content(mensaje["text"])
    msg.add_alternative(mensaje["html"], subtype="html")
    try:
        puerto = int(os.getenv("SMTP_PORT", "587"))
        if puerto == 465:
            conexion = smtplib.SMTP_SSL(host, puerto, timeout=15, context=ssl.create_default_context())
        else:
            conexion = smtplib.SMTP(host, puerto, timeout=15)
            if os.getenv("SMTP_STARTTLS", "1") != "0":
                conexion.starttls(context=ssl.create_default_context())
        with conexion:
            if os.getenv("SMTP_USER"):
                conexion.login(os.environ["SMTP_USER"], os.getenv("SMTP_PASSWORD", ""))
            conexion.send_message(msg)
        return {"sent": True, "error": None}
    except Exception as e:  # el envío no debe romper la creación del invitado
        return {"sent": False, "error": f"No se pudo enviar a {email}: {e.__class__.__name__}"}
