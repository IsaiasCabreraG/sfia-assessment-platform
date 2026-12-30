"""HU-12-3, HU-12-5 y HU-33: descartar, duplicar, uso de un ítem y bloqueo por ejecuciones."""
from tests.conftest import make_user
from tests.test_builder_evaluaciones import _borrador, _item, _put, _s


def _con_items(builder_client, content_client, user, skill, cuantos=2, **campos):
    ids = [_item(content_client, user, skill) for _ in range(cuantos)]
    ev = _borrador(builder_client, user, [skill], **campos)
    _put(builder_client, user, ev, item_version_ids=[_s(i[1]) for i in ids])
    return ev, ids


def _post(builder_client, user, ev, accion, **cuerpo):
    return builder_client.post(f"/evaluations/{ev}/{accion}", headers=user["headers"], json=cuerpo)


def test_descartar_saca_la_evaluacion_de_las_disponibles(builder_client, content_client, docente, skill_ids):
    ev = _borrador(builder_client, docente, [skill_ids[0]["id"]])
    assert _post(builder_client, docente, ev, "discard").json()["status"] == "discarded"
    ids = lambda **q: [e["id"] for e in builder_client.get("/evaluations", headers=docente["headers"], params=q).json()]
    assert ev not in ids() and ev in ids(status="discarded")  # por defecto no se lista
    assert _post(builder_client, docente, ev, "discard").status_code == 400  # ya descartada
    assert _post(builder_client, docente, ev, "publish").status_code in (404, 405)  # «publicada» ya no existe (HU-12-5)
    assert _put(builder_client, docente, ev, name="x").status_code == 400


def test_duplicar_crea_una_evaluacion_nueva_con_el_mismo_diseno(builder_client, content_client, docente, skill_ids):
    ev, ids = _con_items(builder_client, content_client, docente, skill_ids[0]["id"])
    r = _post(builder_client, docente, ev, "duplicate")
    assert r.status_code == 201, r.text
    d = r.json()
    assert d["id"] != ev and d["status"] == "draft" and d["locked"] is False and d["name"].endswith("(copia)")
    assert [i["item_version_id"] for i in d["items"]] == [_s(i[1]) for i in ids]
    assert d["skills"] == builder_client.get(f"/evaluations/{ev}", headers=docente["headers"]).json()["skills"]
    assert _put(builder_client, docente, d["id"], item_version_ids=[]).status_code == 200  # la copia sí se edita
    assert _post(builder_client, docente, ev, "duplicate", name="Mi versión 2").json()["name"] == "Mi versión 2"


def test_el_uso_de_un_item_cuenta_a_todos_y_lista_solo_lo_del_usuario(builder_client, content_client, docente, skill_ids):
    otro = make_user(["teacher_recruiter"])
    ev, ids = _con_items(builder_client, content_client, docente, skill_ids[0]["id"], cuantos=1)
    item = ids[0][0]
    uso = lambda user: builder_client.get(f"/items/{item}/usage", headers=user["headers"]).json()
    assert uso(docente)["evaluations"] == 1 and uso(docente)["public_templates"] == 0
    assert [e["id"] for e in uso(docente)["mine_evaluations"]] == [ev] and uso(docente)["mine_evaluations"][0]["has_executions"] is False
    builder_client.post(f"/evaluations/{ev}/template", headers=docente["headers"], json={"name": "Pública", "visibility": "public"})
    assert uso(otro)["evaluations"] == 1 and uso(otro)["public_templates"] == 1  # otro docente ve las cuentas
    assert uso(otro)["mine_evaluations"] == [] and uso(otro)["mine_templates"] == []  # pero no los nombres ajenos
    assert [t["name"] for t in uso(docente)["mine_templates"]] == ["Pública"]
    privado = _item(content_client, otro, skill_ids[0]["id"], disponible=False)
    assert builder_client.get(f"/items/{privado[0]}/usage", headers=docente["headers"]).status_code == 404
