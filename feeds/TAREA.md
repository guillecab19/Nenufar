# Tarea programada: edición del día

Instrucciones para la sesión de Claude Code que corre 2 o 3 veces por día en este repositorio. Todo en español.

## Pasos

1. Partir de la rama `main` actualizada.
2. Correr `python3 feeds/traer.py`. Deja las notas nuevas en `data/crudo.json` y el estado de cada fuente en `data/reporte-fuentes.json`.
3. Si `data/crudo.json` no tiene notas, terminar sin cambios.
4. Por cada nota de `data/crudo.json`, armar una entrada con el formato de `data/ejemplo.json`:
   - `titulo`: en español, claro y sin clickbait. Si la fuente es en inglés, traducirlo.
   - `resumen`: tres frases cortas en español, solo con lo que dice la nota. Sin opinar ni agregar datos.
   - `texto`: si `texto` trae párrafos, traducirlos completos al español (o dejarlos igual si ya están en español), uno por elemento. Si viene vacío, dejarlo vacío: la app muestra el resumen y el link.
   - `minutos`: palabras del texto original dividido 220, redondeado hacia arriba (mínimo 1).
   - `etiquetas`: dos o tres palabras clave en español.
   - Copiar `id`, `tema`, `fuente`, `url`, `idioma_original`, `imagen` y `publicada` tal cual.
5. Agrupar: si dos o más notas cuentan la misma historia, dejar como principal la más completa y pasar las otras a su campo `grupo` (fuente, url, publicada).
6. Escribir `data/hoy.json`: las notas nuevas primero y después las de `hoy.json` anterior, hasta 60 en total, sin repetir `id`. Actualizar `generado`.
7. Agregar los `id` procesados a `data/vistas.json` (lista; conservar los últimos 2000).
8. Borrar `data/crudo.json` y hacer commit en `main` solo de los archivos de `data/`, con el mensaje `Edición del día: N notas`.
9. Si alguna fuente aparece con error en `data/reporte-fuentes.json` tres corridas seguidas, avisarlo en el resumen final.

## Límites

- No cambiar código, ni `feeds/fuentes.json`, ni nada fuera de `data/`.
- No inventar contenido: si algo no está en la nota, no va.
- Las notas con muro de pago quedan solo con resumen.
