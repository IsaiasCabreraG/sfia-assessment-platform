"""HU-16, HU-32 y HU-33: ejecuciones, invitados con token y bloqueo de la evaluación (Sprint 2, cierre)."""
import hashlib
from datetime import datetime, timedelta, timezone

from shared.db import connect
from tests.conftest import make_user
from tests.test_builder_estados import _con_items, _post
from tests.test_builder_evaluaciones import _borrador, _put, _sk


def _hora(**delta):
    return (datetime.now(timezone.utc) + timedelta(**delta)).isoformat()


def _ejecutar(builder_client, user, ev, inicio=None, cierre=None, **campos):
    return builder_client.post(f"/evaluations/{ev}/executions", headers=user["headers"], json={
        "name": "Grupo A", "starts_at": inicio or _hora(days=1), "ends_at": cierre or _hora(days=2), **campos})


def _x(builder_client, user, x, metodo="get", ruta="", **cuerpo):
    return getattr(builder_client, metodo)(f"/executions/{x}{ruta}", headers=user["headers"], **({"json": cuerpo} if cuerpo else {}))


def test_crear_una_ejecucion_valida_la_evaluacion_y_la_bloquea(builder_client, content_client, docente, skill_ids):
    vacia = _borrador(builder_client, docente, [skill_ids[0]["id"]])
    assert _ejecutar(builder_client, docente, vacia).status_code == 400  # sin ítems
    ev, _ = _con_items(builder_client, content_client, docente, skill_ids[0]["id"])
    otra_skill = _put(builder_client, docente, ev, skills=[_sk(skill_ids[0]["id"], 1, 7), _sk(skill_ids[1]["id"], 1, 7)])
    assert otra_skill.status_code == 200 and _ejecutar(builder_client, docente, ev).status_code == 400  # skill sin ítems
    _put(builder_client, docente, ev, skills=[_sk(skill_ids[0]["id"], 1, 7)])
    for malo in ({"name": " "}, {"cierre": _hora(days=-1)}, {"inicio": _hora(days=3)}, {"duration_minutes": 0}):
        assert _ejecutar(builder_client, docente, ev, **malo).status_code == 400, malo
    r = _ejecutar(builder_client, docente, ev)
    assert r.status_code == 201, r.text
    x = r.json()
    assert x["state"] == "scheduled" and x["duration_minutes"] == 20 and x["invitees"] == []  # duración: la recomendada
    assert _ejecutar(builder_client, docente, ev, duration_minutes=45).json()["duration_minutes"] == 45
    d = builder_client.get(f"/evaluations/{ev}", headers=docente["headers"]).json()
    assert d["locked"] is True and d["executions"] == {"total": 2, "open": 2, "active": 0}  # HU-33
    assert _put(builder_client, docente, ev, name="x").status_code == 400  # HU-12-5: con ejecuciones no se modifica
    assert _post(builder_client, docente, ev, "discard").status_code == 400  # ni se descarta con ejecuciones abiertas
    assert _post(builder_client, docente, ev, "duplicate").json()["locked"] is False  # la copia sí se edita
    mias = builder_client.get("/executions", headers=docente["headers"]).json()
    assert {e["id"] for e in mias} >= {x["id"]} and builder_client.get(
        f"/evaluations/{ev}/executions", headers=docente["headers"]).json()[0]["evaluation_name"]
    ajeno = make_user(["teacher_recruiter"])
    assert _x(builder_client, ajeno, x["id"]).status_code == 404 and _ejecutar(builder_client, ajeno, ev).status_code == 404


def test_reprogramar_terminar_y_eliminar_segun_el_estado(builder_client, content_client, docente, skill_ids):
    ev, _ = _con_items(builder_client, content_client, docente, skill_ids[0]["id"])
    programada = _ejecutar(builder_client, docente, ev).json()["id"]
    r = _x(builder_client, docente, programada, "patch", starts_at=_hora(days=3), ends_at=_hora(days=4), duration_minutes=30)
    assert r.status_code == 200 and r.json()["duration_minutes"] == 30
    assert _x(builder_client, docente, programada, "patch", ends_at=_hora(days=2)).status_code == 400  # cierre antes del inicio
    assert _x(builder_client, docente, programada, "post", "/finish").status_code == 400  # aún no comienza
    en_curso = _ejecutar(builder_client, docente, ev, inicio=_hora(hours=-1), cierre=_hora(hours=5)).json()
    assert en_curso["state"] == "active"
    assert _x(builder_client, docente, en_curso["id"], "patch", starts_at=_hora(days=1)).status_code == 400  # ya comenzó
    assert _x(builder_client, docente, en_curso["id"], "patch", ends_at=_hora(hours=8), name="Nuevo").json()["name"] == "Nuevo"
    assert _x(builder_client, docente, en_curso["id"], "delete").status_code == 400  # solo se elimina una programada
    assert builder_client.get("/executions", headers=docente["headers"], params={"state": "active"}).json()[0]["id"] == en_curso["id"]
    assert _post(builder_client, docente, ev, "discard").status_code == 400  # abiertas
    assert _x(builder_client, docente, en_curso["id"], "post", "/finish").json()["state"] == "closed"
    assert _x(builder_client, docente, en_curso["id"], "patch", name="x").status_code == 400  # cerrada: no cambia
    assert _x(builder_client, docente, programada, "delete").status_code == 200
    assert builder_client.get("/executions", headers=docente["headers"], params={"state": "otro"}).status_code == 400
    assert _post(builder_client, docente, ev, "discard").status_code == 200  # sin abiertas, se puede descartar


def test_invitados_con_token_unico_que_solo_se_muestra_una_vez(builder_client, content_client, docente, skill_ids):
    ev, _ = _con_items(builder_client, content_client, docente, skill_ids[0]["id"])
    x = _ejecutar(builder_client, docente, ev).json()["id"]
    r = _x(builder_client, docente, x, "post", "/invitees", emails=["Ana@Mail.com", "ana@mail.com", "luis@mail.com"])
    assert r.status_code == 201, r.text
    creados = r.json()["created"]
    assert sorted(c["email"] for c in creados) == ["ana@mail.com", "luis@mail.com"]  # sin repetir ni distinguir mayúsculas
    assert len({c["token"] for c in creados}) == 2 and all(len(c["token"]) >= 40 for c in creados)
    with connect() as conn, conn.cursor() as cur:  # se guarda solo el hash
        cur.execute("SELECT token_hash FROM evaluation.execution_invitees WHERE id = %s", (creados[0]["id"],))
        assert cur.fetchone()["token_hash"] == hashlib.sha256(creados[0]["token"].encode()).hexdigest()
    detalle = _x(builder_client, docente, x).json()
    assert len(detalle["invitees"]) == 2 and "token" not in str(detalle) and detalle["invitees_count"] == 2
    de_nuevo = _x(builder_client, docente, x, "post", "/invitees", emails=["ana@mail.com", "pedro@mail.com"]).json()
    assert de_nuevo["skipped"] == ["ana@mail.com"] and [c["email"] for c in de_nuevo["created"]] == ["pedro@mail.com"]
    for malo in ([], ["sin-arroba"], [" "]):
        assert _x(builder_client, docente, x, "post", "/invitees", emails=malo).status_code == 400, malo
    nuevo = _x(builder_client, docente, x, "post", f"/invitees/{creados[0]['id']}/token").json()
    assert nuevo["token"] != creados[0]["token"] and nuevo["email"] == creados[0]["email"]  # regenerar reemplaza el anterior
    assert _x(builder_client, docente, x, "delete", f"/invitees/{creados[1]['id']}").status_code == 200  # antes de comenzar
    assert _x(builder_client, docente, x, "get").json()["invitees_count"] == 2
    en_curso = _ejecutar(builder_client, docente, ev, inicio=_hora(hours=-1), cierre=_hora(hours=5)).json()["id"]
    inv = _x(builder_client, docente, en_curso, "post", "/invitees", emails=["tarde@mail.com"]).json()["created"][0]["id"]
    assert _x(builder_client, docente, en_curso, "delete", f"/invitees/{inv}").status_code == 400  # ya comenzó


def test_correo_de_invitacion_lleva_el_link_y_sale_por_smtp(monkeypatch):
    """El correo trae el link con el token; con SMTP configurado sale por ahí y sin él queda simulado."""
    import socket
    import threading
    from datetime import datetime, timezone
    from builder import correo

    ejecucion = {"name": "Tanda 1", "evaluation_name": "Prueba <b>", "starts_at": datetime.now(timezone.utc),
                 "ends_at": datetime.now(timezone.utc), "duration_minutes": 45}
    m = correo.armar("ana@correo.cl", "tok123", ejecucion)
    assert "?token=tok123" in m["html"] and "?token=tok123" in m["text"] and "&lt;b&gt;" in m["html"]  # el nombre va escapado
    monkeypatch.delenv("SMTP_HOST", raising=False)
    assert correo.enviar("ana@correo.cl", m) == {"sent": False, "error": None}  # sin SMTP: simulado

    recibido = []
    servidor = socket.socket(); servidor.bind(("127.0.0.1", 0)); servidor.listen(1)

    def atender():
        c, _ = servidor.accept(); f = c.makefile("rwb")
        f.write(b"220 listo\r\n"); f.flush()
        datos = False
        while True:
            linea = f.readline()
            if not linea:
                break
            if datos:
                if linea == b".\r\n":
                    datos = False; f.write(b"250 ok\r\n")
                else:
                    recibido.append(linea)
            elif linea.upper().startswith(b"EHLO"):
                f.write(b"250 hola\r\n")
            elif linea.upper().startswith(b"DATA"):
                datos = True; f.write(b"354 sigue\r\n")
            elif linea.upper().startswith(b"QUIT"):
                f.write(b"221 chao\r\n"); f.flush(); break
            else:
                f.write(b"250 ok\r\n")
            f.flush()
        c.close()
    hilo = threading.Thread(target=atender); hilo.start()
    for k, v in {"SMTP_HOST": "127.0.0.1", "SMTP_PORT": str(servidor.getsockname()[1]), "SMTP_STARTTLS": "0",
                 "MAIL_FROM": "Evaluaciones <no-reply@dominio.cl>"}.items():
        monkeypatch.setenv(k, v)
    monkeypatch.delenv("SMTP_USER", raising=False)
    assert correo.enviar("ana@correo.cl", m) == {"sent": True, "error": None}
    hilo.join(5); servidor.close()
    crudo = b"".join(recibido).decode()
    assert "To: ana@correo.cl" in crudo and "no-reply@dominio.cl" in crudo and "tok123" in crudo
