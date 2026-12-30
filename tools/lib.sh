# Funciones comunes de los scripts. No se ejecuta directamente.
# Todos los scripts parten de la raíz del proyecto (.env, requirements.txt y pytest.ini están ahí).

# Entorno virtual dentro del proyecto: .venv en la raíz.
VENV="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/.venv"

# Los paquetes Python viven en carpetas distintas (modules/<módulo>/<paquete>): se ven todos desde PYTHONPATH.
# La raíz va primero para que también se pueda importar `tests`.
exportar_pythonpath() {
    export PYTHONPATH="$PWD:$PWD/modules/identity:$PWD/modules/catalog-sfia:$PWD/modules/content-generation:$PWD/modules/evaluation-builder:$PWD/modules/llm-gateway:$PWD/modules/shared:$PWD/modules/evaluation-execution:$PWD/modules/auto-evaluation:$PWD/modules/analytics"
}

# Crea el entorno virtual (.venv) si falta e instala las dependencias si cambiaron.
preparar_entorno() {
    if [ ! -d "$VENV" ]; then
        echo ">> Creando entorno virtual en .venv"
        virtualenv -q -p /usr/bin/python3 "$VENV"
    fi
    local marca="$VENV/.requirements.sha256" hash
    hash="$(sha256sum requirements.txt | cut -d' ' -f1)"
    if [ ! -f "$marca" ] || [ "$(cat "$marca")" != "$hash" ]; then
        echo ">> Instalando dependencias"
        "$VENV/bin/pip" install -q -r requirements.txt
        echo "$hash" > "$marca"
    fi
}

# Exige .env (lo crea desde .env.example si falta) y lo exporta al entorno.
cargar_env() {
    if [ ! -f .env ]; then
        cp .env.example .env
        echo ">> Se creó .env a partir de .env.example; complétalo" >&2
        exit 1
    fi
    set -a; source .env; set +a
}
