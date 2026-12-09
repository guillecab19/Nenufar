# Datos

Noticias ya procesadas, listas para que las lea la app. Las genera la tarea descrita en [`feeds/README.md`](../feeds/README.md).

- `ejemplo.json` muestra el formato con una nota de ejemplo.
- La tarea escribirá `hoy.json` con las notas del día.

## Campos de cada nota

| Campo | Qué es |
|---|---|
| `id` | Identificador estable de la nota |
| `tema` | Uno de los `id` de `feeds/fuentes.json` |
| `fuente` | Nombre del medio |
| `url` | Link a la nota original |
| `idioma_original` | `es` o `en` |
| `titulo` | Título en español |
| `resumen` | Tres frases cortas |
| `texto` | Nota completa en español, en párrafos. Vacío si tiene muro de pago |
| `imagen` | Imagen principal de la nota original |
| `publicada` | Fecha y hora de publicación (ISO 8601) |
| `minutos` | Tiempo estimado de lectura |
| `etiquetas` | Palabras clave |
| `grupo` | Notas de otras fuentes sobre la misma historia |
