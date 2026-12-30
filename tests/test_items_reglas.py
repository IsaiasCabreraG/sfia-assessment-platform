"""HU-09-2 y HU-09-3: un ítem público no se desactiva ni se vuelve privado; uno privado se elimina; y los ítems
disponibles para el constructor (HU-11-6 a HU-11-8)."""
from tests.conftest import make_user
from tests.samples import SAMPLES
from tests.test_builder_evaluaciones import _borrador, _item, _put, _s, _sk


def _estado(content_client, user, item, estado):
    return content_client.patch(f"/items/{item}/status", json={"status": estado}, headers=user["headers"])


def test_un_item_publico_no_se_desactiva_ni_se_vuelve_privado(content_client, docente, skill_ids):
    publico, privado = (_item(content_client, docente, skill_ids[0]["id"], disponible=d)[0] for d in (True, False))
    assert _estado(content_client, docente, publico, "inactive").status_code == 400
    assert _estado(content_client, docente, privado, "inactive").status_code == 200  # solo uno privado se desactiva
    assert _estado(content_client, docente, privado, "active").status_code == 200
    edicion = {"item": SAMPLES["single_choice"], "estimated_minutes": 10}
    assert content_client.put(f"/items/{publico}", headers=docente["headers"],
                              json={**edicion, "available_to_experts": False}).status_code == 400
    assert content_client.put(f"/items/{privado}", headers=docente["headers"],
                              json={**edicion, "available_to_experts": True}).status_code == 201  # privado → público sí


def test_eliminar_un_item_privado_exige_quitarlo_antes_de_sus_evaluaciones(builder_client, content_client, docente, skill_ids):
    skill = skill_ids[0]["id"]
    privado, version = _item(content_client, docente, skill, disponible=False)
    publico = _item(content_client, docente, skill)[0]
    ajeno = _item(content_client, make_user(["teacher_recruiter"]), skill, disponible=False)[0]
    ev = _borrador(builder_client, docente, [skill])
    _put(builder_client, docente, ev, item_version_ids=[_s(version)])
    borrar = lambda item: content_client.delete(f"/items/{item}", headers=docente["headers"])
    assert borrar(privado).status_code == 400  # está en una evaluación
    uso = builder_client.get(f"/items/{privado}/usage", headers=docente["headers"]).json()
    assert [e["id"] for e in uso["mine_evaluations"]] == [ev]  # lo que muestra el modal
    _put(builder_client, docente, ev, item_version_ids=[])  # «sacarla ahí mismo»
    assert borrar(privado).status_code == 200
    assert content_client.get(f"/items/{privado}", headers=docente["headers"]).status_code == 404
    assert borrar(publico).status_code == 400  # uno público no se elimina
    assert borrar(ajeno).status_code == 404  # uno privado de otro docente ni se ve


def test_los_items_ya_agregados_no_se_ofrecen_y_se_cuentan_por_skill(builder_client, content_client, docente, skill_ids):
    skill = skill_ids[0]["id"]
    a, b = _item(content_client, docente, skill), _item(content_client, docente, skill)
    ev = _borrador(builder_client, docente, [_sk(skill, 1, 7)])
    _put(builder_client, docente, ev, item_version_ids=[_s(a[1])])
    ids = lambda **q: {i["id"] for i in builder_client.get("/available-items", headers=docente["headers"], params={
        "evaluation_id": ev, "skill_ids": [skill], "limit": 100, **q}).json()["items"]}
    assert {a[0], b[0]} <= ids() and a[0] not in ids(exclude_added=True) and b[0] in ids(exclude_added=True)
    assert builder_client.get("/available-items", headers=docente["headers"], params={"exclude_added": True}).status_code == 400
    cuentas = {c["skill_id"]: c["items_count"] for c in builder_client.get("/available-skills", headers=docente["headers"]).json()}
    assert cuentas[_s(skill)] >= 2  # las skills sin ítems no aparecen: el constructor las deshabilita


def test_el_detalle_de_la_evaluacion_indica_la_respuesta_correcta_de_cada_item(builder_client, content_client, docente, skill_ids):
    skill = skill_ids[0]["id"]
    a = _item(content_client, docente, skill)
    ev = _borrador(builder_client, docente, [_sk(skill, 1, 7)])
    d = _put(builder_client, docente, ev, item_version_ids=[_s(a[1])]).json()
    assert d["items"][0]["correct_position"] in (1, 2, 3, 4) and d["items"][0]["correct_answer"] is None  # para el resumen A–D
