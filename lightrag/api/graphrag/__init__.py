"""GraphRAG: capa propia sobre el servidor de LightRAG.

Añade workspaces reales (una instancia de LightRAG por workspace), ajustes y
claves guardados en Postgres (cifrados), claves de API por workspace,
importación de grafos, trabajos en segundo plano, búsqueda global y
comunidades del grafo. El resto de rutas son las de LightRAG sin cambios.
"""
