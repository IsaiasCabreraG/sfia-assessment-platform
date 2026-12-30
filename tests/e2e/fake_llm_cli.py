"""IA simulada para la prueba E2E: lee el prompt por stdin y devuelve ítems de ejemplo del tipo y cantidad pedidos."""
import json
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
from tests.samples import respuesta_desde_prompt  # noqa: E402

prompt = sys.stdin.read()
if prompt.startswith("Eres un corrector"):  # juez de respuestas abiertas (HU-22)
    nombres = re.findall(r"^- (.+?) \(peso \d+\):", prompt, re.M)
    print(json.dumps({"criteria": [{"name": n, "score": 2, "reason": "Cumple en lo principal."} for n in nombres],
                      "summary": "Respuesta correcta en lo central, con poco detalle."}))
else:
    print(respuesta_desde_prompt(prompt))
