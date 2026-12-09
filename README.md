# Nenúfar

App personal para leer noticias y magazines en español, con calma.

Junta en un solo feed notas de tecnología, IA, diseño, marketing y growth, negocios y estrategia, cine y series, psicología de los vínculos, e ideas que cuestionan cómo se hacen las cosas. Lo que está en inglés llega traducido, con un resumen en tres puntos y la nota completa para leer dentro de la app.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Plataforma | App de celular, para uso personal |
| Idioma | Todo en español; las fuentes en inglés se traducen |
| Costo | Cero servicios pagos además del plan de Claude |
| Estética | Calma. Fotos grandes con desenfoque, paneles de vidrio, máscaras en forma de flor, fondo oscuro punteado, rosa empolvado y verde salvia. Referencias: Apple News y Apple Invites |
| Feed | Dos vistas a elección: tarjetas con imagen o lista compacta |
| Lectura | La nota completa se lee dentro de la app (modo lectura). El link al original queda como opción secundaria. Las notas con muro de pago muestran solo el resumen |
| Ritmo | Pocas actualizaciones por día y un "Ya estás al día" al final. Nada de scroll infinito ni urgencias |

## Cómo va a funcionar

```
fuentes (RSS)  →  tarea programada de Claude  →  data/*.json  →  app en el celular
                  (2-3 veces por día: trae,      (en este repo)   (Expo Go)
                   traduce, resume, agrupa)
```

1. **Fuentes**: [`feeds/fuentes.json`](feeds/fuentes.json) lista los medios por tema.
2. **Procesamiento**: una tarea programada de Claude Code corre unas pocas veces por día. Trae las notas nuevas, las traduce, escribe el resumen, agrupa las que cuentan la misma historia y guarda el resultado en `data/`. Usa el plan de Claude que ya existe: no hay API paga ni servidor.
3. **Datos**: archivos JSON en [`data/`](data/). Sin base de datos.
4. **App**: hecha con Expo (React Native) en [`app/`](app/). Se prueba en el celular con Expo Go, gratis, sin publicar en tiendas.

## Estructura

| Carpeta | Qué hay |
|---|---|
| [`design/`](design/) | Prototipos visuales navegables (HTML) |
| [`app/`](app/) | La app con Expo (por empezar) |
| [`feeds/`](feeds/) | Fuentes por tema y la tarea que procesa las notas |
| [`data/`](data/) | Noticias ya procesadas que lee la app |

## Estado

- [x] Análisis de apps de referencia y plan
- [x] Prototipo 1: estructura del feed
- [x] Prototipo 2: dirección visual Nenúfar
- [x] `feeds/traer.py`: trae y filtra las notas (probado con feeds de ejemplo)
- [x] `feeds/TAREA.md`: instrucciones para traducir, resumir y agrupar
- [x] Fuentes verificadas: 26 activas, 24 con notas nuevas el 2026-12-09; 3 sin RSS que funcione (It's Nice That, a16z, HBR)
- [x] Primera edición: `data/hoy.json` con 17 notas, 10 con el texto completo en español
- [x] Tarea programada "Edición Nenúfar": 4:45 y 16:45 (hora de Argentina), para que la edición esté lista a las 5:00 y a las 17:00
- [ ] La tarea todavía no puede subir la edición: falta darle permiso de escritura sobre el repo
- [x] App con Expo: feed, vistas tarjeta/lista, lectura completa, guardados, actualizar (ver `app/README.md`)
- [ ] Probar en el celular una o dos semanas y ajustar
