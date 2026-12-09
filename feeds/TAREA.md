# Tarea programada: edición del día

Instrucciones para la sesión de Claude Code que corre 2 o 3 veces por día en este repositorio. Todo en español.

## Pasos

1. Partir de la rama `main` actualizada.
2. Correr `python3 feeds/traer.py`. Deja las notas nuevas en `data/crudo.json` y el estado de cada fuente en `data/reporte-fuentes.json`.
3. Si `data/crudo.json` no tiene notas, terminar sin cambios.
4. Elegir hasta 20 notas: priorizar las que tienen texto o descripción suficiente para resumir con fidelidad, y saltear las que no se puedan resumir sin inventar (por ejemplo, un link sin descripción). Mantener variedad de temas.
5. Por cada nota elegida, armar una entrada con el formato de `data/ejemplo.json`:
   - `titulo`: en español, claro y sin clickbait. Si la fuente es en inglés, traducirlo.
   - `resumen`: tres frases cortas en español, solo con lo que dice la nota. Sin opinar ni agregar datos.
   - `texto`: si la nota está en español, dejar los párrafos como vienen. Si está en inglés y tiene hasta 1.200 palabras, traducirla completa, un párrafo por elemento. Si es más larga o viene vacía, dejar `texto` vacío: la app muestra el resumen y abre el original dentro de la app. Así cada edición no consume demasiado del plan.
   - Antes de traducir, descartar párrafos que no sean de la nota (avisos de suscripción, notas relacionadas, créditos del autor). `traer.py` ya filtra la mayoría.
   - `minutos`: palabras del texto original dividido 220, redondeado hacia arriba (mínimo 1).
   - `etiquetas`: dos o tres palabras clave en español.
   - `tema`: el de la fuente, salvo que la nota sea claramente de otro tema (por ejemplo, una nota de cine en un medio de tecnología).
   - Copiar `id`, `fuente`, `url`, `idioma_original`, `imagen` y `publicada` tal cual.
6. Agrupar: si dos o más notas cuentan la misma historia, dejar como principal la más completa y pasar las otras a su campo `grupo` (fuente, url, publicada).
7. Escribir `data/hoy.json`: las notas nuevas primero y después las de `hoy.json` anterior, hasta 60 en total, sin repetir `id`. Actualizar `generado`.
8. Agregar todos los `id` de `data/crudo.json` (elegidos o no) a `data/vistas.json` (lista; conservar los últimos 2000).
9. Borrar `data/crudo.json` y hacer commit en `main` solo de los archivos de `data/`, con el mensaje `Edición del día: N notas`.
10. Si alguna fuente aparece con error en `data/reporte-fuentes.json` tres corridas seguidas, avisarlo en el resumen final.

## Límites

- No cambiar código, ni `feeds/fuentes.json`, ni nada fuera de `data/`.
- No inventar contenido: si algo no está en la nota, no va.
- Las notas con muro de pago quedan solo con resumen.
