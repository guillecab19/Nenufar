# Tarea programada: edición del día

Instrucciones para la sesión de Claude Code que corre 2 o 3 veces por día en este repositorio. Todo en español.

## Pasos

1. Partir de la rama `main` actualizada.
2. Correr `python3 feeds/traer.py`. Deja las notas nuevas en `data/crudo.json` y el estado de cada fuente en `data/reporte-fuentes.json`.
3. Si `data/crudo.json` no tiene notas, terminar sin cambios.
4. Elegir hasta 24 notas. Quien lee trabaja en diseño y marketing en Argentina y quiere estar al día con lo que de verdad importa en su industria. Orden de prioridad:
   - Cambios en plataformas que afectan el trabajo: políticas, algoritmos, anuncios y búsqueda de Google, Meta, TikTok, YouTube, Apple, LinkedIn; lanzamientos y cambios en herramientas de IA (OpenAI, Anthropic, Google, Adobe, Canva, Figma).
   - IA práctica: cómo usar mejor ChatGPT, Claude o Gemini en el trabajo, prompts, formatos, automatizaciones, herramientas nuevas que se puedan probar (en la línea de creadores como Arcadi Mayor).
   - Marketing, SEO y redes: SEO y GEO (aparecer en respuestas de IA), cambios de algoritmo, novedades y políticas de Meta, Instagram, TikTok, YouTube y LinkedIn, anuncios, casos y tendencias de contenido y creadores.
   - Diseño, video y animación: diseño gráfico, branding, tipografía, motion, animación, video y edición; técnicas, novedades de programas (Adobe, Figma, Blender, DaVinci, After Effects, Cinema 4D) y tendencias. No arquitectura ni interiorismo.
   - Cultura y nuevas formas de trabajar.
   - Psicología y vínculos, y masculinidades y diversidad: al menos 2 notas de cada uno cuando haya. Preferir ensayos, investigación, cultura, bienestar, logros y experiencias; no solo malas noticias.
   - Saltear rumores, ofertas y comparativas de productos, notas de relleno y las que no se puedan resumir sin inventar (por ejemplo, un link sin descripción).
   Mantener variedad de temas y un tono calmo: si hay que elegir entre dos notas parecidas, la que informa sin alarmar.
5. Por cada nota elegida, armar una entrada con el formato de `data/ejemplo.json`:
   - `titulo`: en español, claro y sin clickbait. Si la fuente es en inglés, traducirlo.
   - `resumen`: tres frases cortas en español, solo con lo que dice la nota. Sin opinar ni agregar datos.
   - `texto`: si la nota está en español, dejar los párrafos como vienen. Si está en inglés y tiene hasta 1.500 palabras, traducirla completa, un párrafo por elemento.
   - Si está en inglés y es más larga, escribir una versión breve fiel: entre 6 y 9 párrafos en español que sigan el orden de la nota, solo con lo que dice (sin opinar ni agregar datos), y poner `"breve": true`. Así se puede leer en la app sin traducir notas enteras muy largas.
   - Si el texto viene vacío o cortado (muro de pago) pero la descripción alcanza, escribir 2 o 3 párrafos con lo que dice la descripción y poner `"breve": true`. Si no alcanza ni para eso, dejar `texto` vacío: la app muestra el resumen y abre la original.
   - `consulta`: una búsqueda corta en español (4 a 8 palabras) para saber más del tema de fondo, por ejemplo `cambios algoritmo Google búsqueda diciembre 2026`. La app la usa en el botón "Saber más".
   - Antes de traducir, descartar párrafos que no sean de la nota (avisos de suscripción, notas relacionadas, créditos del autor). `traer.py` ya filtra la mayoría.
   - `minutos`: palabras del texto original dividido 220, redondeado hacia arriba (mínimo 1).
   - `etiquetas`: dos o tres palabras clave en español.
   - `tema`: el de la fuente, salvo que la nota sea claramente de otro tema (por ejemplo, una nota de cine en un medio de tecnología).
   - Copiar `id`, `fuente`, `url`, `idioma_original`, `imagen` y `publicada` tal cual.
   - Cada nota lleva siempre todos los campos de `data/ejemplo.json`, aunque estén vacíos: `grupo: []`, `texto: []`, `etiquetas` y `breve`. Una nota sin `grupo` dejaba la pantalla en blanco en versiones viejas de la app.
6. Agrupar: si dos o más notas cuentan la misma historia, dejar como principal la más completa y pasar las otras a su campo `grupo` (fuente, url, publicada).
7. Escribir `data/hoy.json`: las notas nuevas primero y después las de `hoy.json` anterior, hasta 60 en total, sin repetir `id`. Actualizar `generado`.
8. Agregar todos los `id` de `data/crudo.json` (elegidos o no) a `data/vistas.json` (lista; conservar los últimos 2000).
9. Borrar `data/crudo.json` y hacer commit en `main` solo de los archivos de `data/`, con el mensaje `Edición del día: N notas`.
10. Si alguna fuente aparece con error en `data/reporte-fuentes.json` tres corridas seguidas, avisarlo en el resumen final.

## Fuentes nuevas

Las fuentes con `"verificado": false` en `feeds/fuentes.json` se sumaron sin probar. En el resumen final, listar las que dieron error en `data/reporte-fuentes.json`, para corregirlas.

## Límites

- No cambiar código, ni `feeds/fuentes.json`, ni nada fuera de `data/`.
- No inventar contenido: si algo no está en la nota, no va.
- Las notas con muro de pago quedan solo con resumen.
