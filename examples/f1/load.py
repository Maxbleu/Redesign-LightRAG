"""Carga el grafo de ejemplo con la API: 27 entidades y 79 relaciones, sin gastar en un LLM.

    python3 examples/f1/load.py
    python3 examples/f1/load.py --url https://mi-servicio.up.railway.app --key grk_live_...

Solo usa la biblioteca estándar, para que sirva de modelo en otros programas. Los embeddings ya
tienen que estar configurados en la interfaz.
"""

import argparse
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

GRAPH = Path(__file__).with_name("graph.json")


def main() -> None:
    options = argparse.ArgumentParser(description="Carga el grafo de ejemplo de F1.")
    options.add_argument("--url", default="http://localhost:9621")
    options.add_argument("--key", help="clave de API; sin cuentas no hace falta")
    options.add_argument("--workspace", default="f1", help="se crea si no existe")
    args = options.parse_args()

    def call(method: str, path: str, body: dict | None = None) -> dict:
        headers = {
            "Content-Type": "application/json",
            "LIGHTRAG-WORKSPACE": args.workspace,
        }
        if args.key:
            headers["X-API-Key"] = args.key
        data = None if body is None else json.dumps(body).encode()
        url = args.url.rstrip("/") + path
        request = urllib.request.Request(url, data, headers, method=method)
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            raise SystemExit(f"{method} {path}: {error.code} {error.read().decode()}")

    job = call("POST", "/graph/import", json.loads(GRAPH.read_text(encoding="utf-8")))
    while job["status"] not in ("done", "failed", "cancelled"):
        time.sleep(1)
        job = call("GET", f"/graph/import/{job['id']}")
        print(f"{job['done']} de {job['total']}")
    if job["status"] != "done":
        raise SystemExit(f"No se ha cargado el grafo: {job['message']}")

    stats = call("GET", "/graph/stats")
    print(
        f"{job['message']}. El workspace «{args.workspace}» tiene "
        f"{stats['entities']} entidades y {stats['relations']} relaciones."
    )


if __name__ == "__main__":
    main()
