"""Crea el carrusel de la cabecera del README a partir de las fotos de docs/images.

    python scripts/build_carousel.py

GitHub no deja poner JavaScript ni estilos en un README, pero sí enseña imágenes SVG, y una
imagen SVG puede llevar su propia animación. Cada carrusel es un solo archivo con las fotos
dentro, porque una imagen tampoco puede cargar otras. Hay uno para el tema oscuro y otro para
el claro. Quien tiene desactivadas las animaciones en su sistema ve quieta la primera foto.
"""

from base64 import b64encode
from pathlib import Path

IMAGES = Path(__file__).parents[1] / "docs" / "images"
OUTPUT = "carrusel-{theme}.svg"

# Foto (docs/images/<nombre>-<tema>.webp) y lo que se lee debajo.
SLIDES = [
    ("grafo", "Tus documentos, convertidos en un grafo"),
    ("traza", "Pregunta y mira qué parte del grafo responde"),
    ("consulta", "Respuestas con sus fuentes"),
    ("documentos", "Sube archivos y sigue cómo se leen"),
    ("endpoint", "Una API con el código listo para copiar"),
    ("conexiones", "Todo se configura desde la pantalla"),
]
THEMES = {
    "dark": {
        "text": "#e6edf3",
        "dot": "#484f58",
        "active": "#f57f17",
        "edge": "#30363d",
    },
    "light": {
        "text": "#1f2328",
        "dot": "#d1d9e0",
        "active": "#d9670a",
        "edge": "#d1d9e0",
    },
}

WIDTH, PHOTO_HEIGHT, HEIGHT = 1440, 900, 1004
HOLD, MOVE = 4.6, 0.8  # segundos parada en cada foto y pasando a la siguiente
DOT_GAP = 30


def keyframes(name: str, positions: list[float]) -> str:
    """Se queda en cada posición y pasa a la siguiente; la última es donde vuelve a empezar."""
    turns = len(positions) - 1
    steps = []
    for i, x in enumerate(positions[:-1]):
        start = 100 * i / turns
        end = start + 100 / turns * HOLD / (HOLD + MOVE)
        steps.append(f"{start:.3f}%,{end:.3f}%{{transform:translateX({x:g}px)}}")
    steps.append(f"100%{{transform:translateX({positions[-1]:g}px)}}")
    return f"@keyframes {name}{{{''.join(steps)}}}"


def carousel(theme: str) -> str:
    colors, count = THEMES[theme], len(SLIDES)
    duration = count * (HOLD + MOVE)
    # La primera foto se repite al final para que la vuelta no dé un salto.
    strip = [-WIDTH * i for i in range(count + 1)]
    dots = [DOT_GAP * i for i in range(count)] + [0]
    first_dot = (WIDTH - DOT_GAP * (count - 1)) / 2

    photos, captions = [], []
    for i, (name, caption) in enumerate(SLIDES):
        data = b64encode((IMAGES / f"{name}-{theme}.webp").read_bytes()).decode()
        photos.append(
            f'<image id="photo{i}" x="{WIDTH * i}" width="{WIDTH}" height="{PHOTO_HEIGHT}" '
            f'href="data:image/webp;base64,{data}"/>'
        )
        captions.append(f'<text x="{WIDTH * i + WIDTH / 2:g}">{caption}</text>')
    photos.append(f'<use href="#photo0" x="{WIDTH * count}"/>')
    captions.append(f'<text x="{WIDTH * count + WIDTH / 2:g}">{SLIDES[0][1]}</text>')
    marks = "".join(
        f'<circle cx="{first_dot + DOT_GAP * i:g}" r="6"/>' for i in range(count)
    )

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {HEIGHT}" width="{WIDTH}" height="{HEIGHT}" role="img">
<title>Pantallas de Redesign LightRAG</title>
<style>
.strip{{animation:slide {duration:g}s cubic-bezier(.65,0,.35,1) infinite}}
.active{{animation:dot {duration:g}s cubic-bezier(.65,0,.35,1) infinite}}
{keyframes("slide", strip)}
{keyframes("dot", dots)}
@media (prefers-reduced-motion:reduce){{.strip,.active{{animation:none}}}}
</style>
<clipPath id="frame"><rect width="{WIDTH}" height="{PHOTO_HEIGHT}" rx="14"/></clipPath>
<g clip-path="url(#frame)"><g class="strip">{"".join(photos)}</g></g>
<rect x="1" y="1" width="{WIDTH - 2}" height="{PHOTO_HEIGHT - 2}" rx="13" fill="none" stroke="{colors["edge"]}" stroke-width="2"/>
<g class="strip" transform-origin="0 0" fill="{colors["text"]}" text-anchor="middle" font-size="32" font-weight="600" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif"><g transform="translate(0 {PHOTO_HEIGHT + 52})">{"".join(captions)}</g></g>
<g transform="translate(0 {PHOTO_HEIGHT + 88})"><g fill="{colors["dot"]}">{marks}</g><circle class="active" cx="{first_dot:g}" r="8" fill="{colors["active"]}"/></g>
</svg>
"""


def main() -> None:
    for theme in THEMES:
        output = IMAGES / OUTPUT.format(theme=theme)
        output.write_text(carousel(theme), encoding="utf-8")
        print(f"{output.name}: {output.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
