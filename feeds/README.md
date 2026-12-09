# Fuentes y procesamiento

[`fuentes.json`](fuentes.json) lista los medios por tema. Cada fuente tiene nombre, idioma, dirección RSS y si ya se verificó que responde.

## Qué hará la tarea de procesamiento (por construir)

Corre 2 o 3 veces por día como tarea programada de Claude Code:

1. Lee cada RSS y se queda con las notas nuevas.
2. Descarga el texto de la nota cuando es de acceso libre. Si tiene muro de pago, usa solo lo que trae el RSS.
3. Si está en inglés, traduce el título y el texto.
4. Escribe un resumen en tres puntos y etiquetas.
5. Agrupa las notas que cuentan la misma historia.
6. Guarda el resultado en `data/` con el formato de [`data/ejemplo.json`](../data/ejemplo.json).

## Para que funcione

El entorno donde corre la tarea tiene que permitir conexiones a los dominios de las fuentes. Hoy los bloquea, así que hay que habilitarlos antes de la primera corrida.
