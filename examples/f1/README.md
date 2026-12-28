# Ejemplo: Fórmula 1

19 pilotos, 4 equipos y 4 circuitos. Las relaciones dicen quién pilotó para quién, durante cuántas temporadas, y cuántas veces ha ganado cada uno en cada circuito, con qué equipo y en qué años. Llega hasta el final de la temporada 2025.

## Cargarlo

Con la aplicación en marcha y los embeddings configurados:

```bash
python3 examples/f1/load.py
```

Crea el workspace `f1` y escribe 27 entidades y 79 relaciones. No usa el modelo de lenguaje, así que no gasta más que los embeddings: menos de un céntimo, o nada si son locales. Se puede repetir sin duplicar datos.

Si la aplicación no está en tu máquina o pide acceso:

```bash
python3 examples/f1/load.py --url https://mi-servicio.up.railway.app --key grk_live_…
```

También se puede cargar sin Python: en la interfaz, **API › Importar grafo**, suelta [`graph.json`](graph.json).

## Qué probar

1. **Grafo.** Aparecen cuatro comunidades y cada una es un equipo. Nadie lo ha escrito en los datos: sale de las relaciones. Cada circuito cae con el equipo que más lo ha marcado, como Silverstone con Mercedes.
2. **Una entidad.** Pulsa *Lewis Hamilton*: se ven sus siete relaciones, y las líneas más gruesas son la de Mercedes, con 12 temporadas, y la de Silverstone, donde ha ganado nueve veces.
3. **Una pregunta.** Escribe en la barra de abajo «¿Quién ha ganado más veces en Silverstone?» y mira qué parte del grafo se ilumina. Con un grafo tan pequeño, pon `top_k` a 5 en **Consulta** para que no se ilumine casi todo.
4. **Los documentos.** En **Ajustes › Fragmentación y extracción**, añade los tipos `driver`, `constructor` y `circuit`. Después sube los archivos de [`documents/`](documents/). Esta vez sí trabaja el modelo de lenguaje: saca las entidades de cada texto y las une a las que ya había.

## Archivos

| Archivo                                                              | Qué es                                                            |
| -------------------------------------------------------------------- | ----------------------------------------------------------------- |
| [`graph.json`](graph.json)                                           | El grafo, en el [formato de importación](../../docs/grafo.md#importar-un-grafo-propio) |
| [`load.py`](load.py)                                                 | Lo carga con la API. Sirve de modelo para cargar tus propios datos |
| [`documents/`](documents/)                                           | Dos textos en Markdown y una tabla en CSV                         |
