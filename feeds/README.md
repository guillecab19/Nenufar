# Fuentes y procesamiento

[`fuentes.json`](fuentes.json) lista los medios por tema. Cada fuente tiene nombre, idioma, dirección RSS y si ya se verificó que responde.

## Cómo se procesa

Dos partes:

- [`traer.py`](traer.py) hace lo mecánico: lee los RSS, filtra lo nuevo, baja el texto completo cuando es de acceso libre y deja todo en `data/crudo.json`. Solo usa Python estándar. Se puede probar sin red con `python3 feeds/traer.py --archivo un-feed.xml`.
- [`TAREA.md`](TAREA.md) son las instrucciones para la tarea programada de Claude, que traduce, resume, agrupa y escribe `data/hoy.json`.

En conjunto, 2 o 3 veces por día:

1. Lee cada RSS y se queda con las notas nuevas.
2. Descarga el texto de la nota cuando es de acceso libre. Si tiene muro de pago, usa solo lo que trae el RSS.
3. Si está en inglés, traduce el título y el texto.
4. Escribe un resumen en tres puntos y etiquetas.
5. Agrupa las notas que cuentan la misma historia.
6. Guarda el resultado en `data/` con el formato de [`data/ejemplo.json`](../data/ejemplo.json).

## Para que funcione

El entorno donde corre la tarea tiene que permitir conexiones a los dominios de las fuentes. Hoy los bloquea: `traer.py` ya se probó con feeds de ejemplo (RSS y Atom), pero la corrida real devuelve "403 Forbidden" en todas las fuentes hasta que se habiliten.
