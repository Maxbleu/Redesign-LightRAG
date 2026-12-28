# El grafo

La interfaz, la API y la búsqueda usan las mismas definiciones, calculadas sobre todo el workspace y no sobre lo que se ve en pantalla.

- [Conceptos](#conceptos)
- [El lienzo](#el-lienzo)
- [La traza de una pregunta](#la-traza-de-una-pregunta)
- [Cómo se llena](#cómo-se-llena)
- [Importar un grafo propio](#importar-un-grafo-propio)

## Conceptos

| Concepto                | Qué es                                                                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **Entidad**             | Un nodo. Se identifica por su nombre exacto y tiene un tipo, que es texto libre, y una descripción                           |
| **Relación**            | Une dos entidades. **No tiene dirección**: A con B y B con A son la misma, y solo hay una por pareja                         |
| **Peso**                | Cuánto importa una relación: las veces que sale en los documentos o el valor que se le dé a mano. Se ve en el grosor         |
| **Tamaño del punto**    | Número de relaciones de la entidad en todo el workspace, aunque en el lienzo se vean menos                                   |
| **Comunidad**           | Grupo de entidades más unidas entre sí que con el resto. Lleva el nombre de la que más relaciones tiene **dentro del grupo** |
| **Resolución**          | Cambia el cálculo de las comunidades: más alta, más grupos y más pequeños                                                    |
| **Cohesión**            | Cambia solo el dibujo: cuánto se juntan en el lienzo los miembros de una comunidad                                           |
| **Modularidad**         | Cómo de separadas están las comunidades. Por debajo de 0,3, el grafo apenas tiene grupos                                     |
| **Traza**               | Lo que LightRAG recupera de verdad para una pregunta                                                                         |

Las comunidades se calculan con el método de Louvain, los pesos de las relaciones y una semilla fija: el mismo grafo da siempre las mismas, numeradas de mayor a menor. Las entidades sin relaciones no forman comunidad y se cuentan aparte.

Como las relaciones no tienen dirección, quién hizo qué («A ganó a B») solo se sabe por el texto de la descripción. Escríbela completa: «Lewis Hamilton ganó en Silverstone en 2008 con McLaren».

## El lienzo

- **Mover y acercar.** Arrastra el fondo y usa la rueda, o los dos dedos en el teléfono. El recuadro del minimapa marca lo que se ve, y también se puede arrastrar. Al 100 % cabe el grafo entero.
- **Ver una entidad.** Púlsala: el panel enseña su descripción, sus propiedades, sus relaciones y la comunidad a la que pertenece. Desde ahí se edita, se fusiona con otra o se borra.
- **Ver una comunidad.** Pulsa su etiqueta o su fila en el panel **Comunidades** para saber qué la une.
- **Buscar.** <kbd>Ctrl</kbd> <kbd>K</kbd> busca entidades, relaciones, documentos y fragmentos, por palabras exactas, por significado o las dos cosas a la vez. Se puede limitar a un tipo o a una comunidad.
- **Ver solo una parte.** El botón de arriba a la izquierda elige una entidad de partida, a cuántos saltos llegar y cuántas entidades dibujar como máximo.
- **Reparto.** *Force Atlas* junta lo que está relacionado; *Circular* coloca los puntos en círculo, por comunidades.
- **Vista del grafo** enciende y apaga los nombres, las etiquetas de las relaciones, el minimapa y la leyenda, y esconde las entidades con pocas relaciones.

El lienzo se actualiza solo cuando algo escribe en el grafo, sea una ingesta, una importación o un flujo de n8n, sin perder el zoom ni la selección. Los filtros van en la dirección de la página: copiarla comparte la vista.

## La traza de una pregunta

Escribe una pregunta en la barra de abajo del grafo. Se queda resaltado lo que LightRAG recupera para contestarla y se atenúa el resto. Sirve para entender por qué una respuesta es buena o mala:

- Si no se ilumina lo que esperabas, el problema es de recuperación: faltan datos, sobran resultados o el modelo de embeddings no entiende la pregunta.
- Si se ilumina lo correcto y la respuesta falla, el problema es del modelo que la escribe.
- Si se ilumina casi todo, baja `top_k` en **Consulta**.

Desde una respuesta de **Consulta** se llega a la misma vista con **Traza en el grafo**.

## Cómo se llena

| Camino                  | Cuándo                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Subir documentos**    | Tienes textos. El modelo de lenguaje saca las entidades y las relaciones. Admite PDF, Word, Excel, PowerPoint, Markdown, CSV y muchos más |
| **Importar un grafo**   | Ya tienes los datos ordenados, por ejemplo en una base de datos. No usa el modelo de lenguaje, solo los embeddings        |
| **A mano**              | Crear, editar o fusionar entidades sueltas desde el lienzo o con la API                                                   |

Los tres se pueden mezclar en el mismo workspace. Si un documento habla de una entidad que ya estaba, se añade a la suya.

## Importar un grafo propio

Es un JSON con dos listas. El [grafo de ejemplo](../examples/f1/graph.json) sirve de plantilla.

```json
{
  "entities": [
    {
      "entity_name": "Lewis Hamilton",
      "entity_type": "driver",
      "description": "Piloto británico, siete veces campeón del mundo.",
      "source_id": "mi-base-de-datos"
    }
  ],
  "relationships": [
    {
      "src_id": "Lewis Hamilton",
      "tgt_id": "Mercedes",
      "keywords": "pilotó para",
      "description": "Lewis Hamilton pilotó para Mercedes 12 temporadas, de 2013 a 2024.",
      "weight": 12
    }
  ]
}
```

- Solo son obligatorios `entity_name`, `src_id` y `tgt_id`.
- **La descripción es lo que se busca y lo que lee el modelo.** Una frase completa funciona mucho mejor que una etiqueta.
- `keywords` es el texto que se ve sobre la línea y ayuda a encontrar la relación.
- Se puede repetir la carga: cada entidad se reconoce por su nombre y cada relación por su pareja, así que no se duplica nada. `on_conflict` decide si lo que ya existe se actualiza (`update`) o se deja como está (`skip`).
- Primero se revisa todo. Si una fila está mal, la respuesta dice cuál y no se escribe ninguna. Con `dry_run: true` solo se revisa.

Se carga desde **API › Importar grafo**, soltando el archivo, o con [`POST /graph/import`](api.md#cargar-un-grafo-sin-llm).
