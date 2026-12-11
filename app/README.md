# App

La app de Nenúfar, hecha con Expo (React Native). Se prueba con **Expo Go** en el celular, sin publicar en tiendas y sin pagar nada.

## Qué tiene

- **Hoy**: carrusel de destacadas, filtro por tema y la lista "Para leer con calma"
- Vista **tarjetas** o **lista** (con la foto recortada en forma de trébol). La elección queda guardada.
- **Actualizar**: el botón de arriba o tirar la lista hacia abajo traen la última edición
- **Detalle** con tres pestañas:
  - **Resumen**: tres frases
  - **Leer**: la nota completa en español, con letra para leer (Newsreader), botón **Aa** para agrandar la letra y botón para **escucharla** en voz alta (usa la voz en español del teléfono; prefiere la de Argentina si está instalada)
  - **Fuentes**: el medio original y otros que contaron lo mismo
- Si una nota no tiene el texto completo, la original se abre dentro de la app
- **Guardados**: guarda la nota entera, así se lee aunque no haya conexión
- Hoy muestra las notas del día (publicadas hasta 24 h antes de la edición) sin leer; las anteriores quedan detrás de "Ver más"
- Una nota queda leída al llegar al final (aparece un check animado con "Deshacer"), al terminar de escucharla o al abrir la original. Las leídas salen de la lista y se ven en el filtro "Leídas"; se van con la próxima edición
- Mantener apretada una nota la marca o desmarca como leída, con un aviso para deshacer
- Buscador (lupa): busca en título, resumen, texto, fuente y etiquetas de toda la edición, sin importar tildes
- Tres tamaños de letra para leer (botón Aa)
- Al final de cada nota, "¿Querés saber más?": abre Claude con la pregunta ya escrita, busca el tema en Google o sugiere notas parecidas de la misma edición
- Si una nota no trae el texto completo, la pestaña Leer muestra el resumen y lo avisa; las notas largas en inglés llegan como versión breve traducida
- La app completa los campos que le falten a una nota al cargar la edición, para que nunca quede una pantalla en blanco
- Dentro de una nota: deslizar a la izquierda o a la derecha pasa a la siguiente o a la anterior; deslizar hacia abajo desde arriba vuelve a la lista
- Mientras lee en voz alta, la pantalla acompaña el párrafo que suena
- **Libros**: lector de ePub (solo en la versión web). Los libros se guardan en el teléfono (IndexedDB), no se suben a ningún lado
  - "Agregar libro" abre Archivos; sirven los .epub sin DRM (Standard Ebooks, Gutenberg, los convertidos con Calibre)
  - Vertical: una página; horizontal: dos. Botón "Scroll" para leer un capítulo de corrido; al final de cada capítulo hay un botón para seguir con el próximo
  - Abajo siempre están ‹ y › (en Páginas pasan de página, en Scroll de capítulo), el tamaño de letra y el modo, con capítulo, número de página y porcentaje
  - También se pasa de página tocando los costados o deslizando; tocar el centro muestra u oculta la barra de arriba; deslizar hacia abajo cierra
  - El libro se muestra con scripts permitidos (Safari no entrega toques ni selección si no), pero antes se borra todo código que traiga el ePub
  - Elegir texto → "Resaltar" o "Preguntarle a Claude". Tocar un resaltado permite quitarlo. Índice con capítulos y resaltados
  - Recuerda dónde quedaste, con capítulo y porcentaje. Mantener apretado un libro lo borra (con "Deshacer")
  - Escuchar (botón del parlante): lee en voz alta desde la página que se ve, con la voz elegida en Ajustes. Marca el párrafo que suena, pasa de página solo y sigue con el capítulo siguiente. Tocar un párrafo lo lee desde ahí
  - **Modo audiolibro** (con una voz natural, Daniela o Claude): el audio se arma por adelantado en el teléfono y suena continuo, como un audiolibro. Reproductor con línea de tiempo del capítulo (tocala para ir a ese momento; lo ya armado se ve sombreado), −10 s, +30 s, pausa y detener; también desde la pantalla bloqueada y los auriculares. La página acompaña la frase que suena; si pasás de página a mano, la voz no te arrastra por unos segundos
  - Con la voz del iPhone se lee en vivo, frase por frase, con retroceder/adelantar de a una frase
  - Marcadores: el botón de marcador guarda la página; aparecen en el índice, en la pestaña Marcadores
  - Lo que resaltás aparece en Guardados, en "De tus libros": abrir el libro en esa frase, preguntarle a Claude, compartir o sacarla de Guardados (sigue resaltada en el libro)
- **Ajustes**: token de GitHub y estado de la edición

## De dónde salen las notas

La app lee `data/hoy.json` del repo con la API de GitHub. El repo es privado, así que necesita un **token de solo lectura**:

1. Entrar a <https://github.com/settings/personal-access-tokens/new>
2. **Repository access** → Only select repositories → `nenufar`
3. **Permissions** → Contents → Read-only
4. Copiar el token y pegarlo en **Ajustes** dentro de la app

El token queda guardado en el celular (SecureStore) y nunca entra al repo. Sin token, la app muestra una edición de muestra (`assets/muestra.json`). La última edición que bajó se guarda para leerla sin conexión.

## Cómo abrirla en el celular

1. Instalar **Expo Go** (gratis, iPhone o Android).
2. En una computadora con Node instalado, desde esta carpeta:

```bash
npm install
```

```bash
npx expo start
```

3. Escanear el código QR con la cámara (iPhone) o con Expo Go (Android). El celular y la computadora tienen que estar en la misma red Wi‑Fi. Si no, usar `npx expo start --tunnel`.

## Versión web (la que se usa en el iPhone)

La misma app se publica como web app en **Cloudflare Pages** (plan gratis). Se abre en Safari y, con Compartir → "Agregar a inicio", queda con ícono propio y a pantalla completa.

Configuración del proyecto en Cloudflare Pages:

| Campo | Valor |
|---|---|
| Rama de producción | `main` |
| Directorio raíz | `app` |
| Comando de compilación | `npm run build:web` |
| Directorio de salida | `dist` |
| Rutas de compilación (incluir) | `app/*` |

Las voces naturales (Daniela y Claude, unos 63 MB cada una) se copian dentro del sitio al compilar: `scripts/voces.mjs` las baja de Hugging Face y las parte en pedazos de 20 MB (Cloudflare acepta hasta 25 MB por archivo). El teléfono las baja del propio sitio la primera vez y después quedan guardadas. Si la copia falla, la compilación sigue igual y la app las busca en Hugging Face como antes.

Con esa última regla, las ediciones de noticias (que solo tocan `data/`) no vuelven a publicar el sitio: la app trae las notas sola desde GitHub. La edición de muestra que va dentro del sitio no lleva los textos completos, solo títulos y resúmenes, porque la dirección del sitio es pública (aunque no aparece en buscadores).

**Voces naturales (Piper).** En la versión web, Ajustes ofrece voces de [Piper](https://github.com/rhasspy/piper) (código abierto, MIT): Daniela (Argentina) y Claude (México). El modelo (~63 MB) se baja una vez desde Hugging Face (repositorio oficial, con una réplica de respaldo) y queda en el teléfono; el audio se genera en el iPhone, frase por frase. El resto del motor se sirve desde el mismo sitio, en `public/voz/`: `onnxruntime-web` 1.18 (MIT) y el fonetizador de `piper-tts-web` / `piper-wasm` (MIT, con datos de espeak-ng, GPL-3.0). Si algo falla, la app dice qué archivo y por qué.

**Audiolibro (`src/audiolibro.ts`).** Con una voz natural, cada capítulo se parte en tramos de ~40 segundos (unas 650 letras) que la voz arma en segundo plano (`public/voz/obrero.js`, un Web Worker; si el teléfono no lo permite, en la pantalla principal). Primero el tramo donde empezás, después los siguientes y los próximos capítulos, hasta tener ~30 minutos listos. Cada tramo se guarda en IndexedDB (`nenufar-libros`, almacén `audio`) como PCM de 16 bits, con el segundo en que empieza cada frase; entre frases hay 0,28 s de silencio y entre párrafos 0,6 s. Suena con un único `<audio>` (un WAV armado al vuelo; cuando el capítulo está completo, un solo archivo), con `MediaSession` para la pantalla bloqueada. Se borra el audio de los capítulos ya escuchados (queda el anterior). En Ajustes, "Probar la velocidad del teléfono" mide cuántos segundos tarda en armar cada segundo de voz.

En la web no existen la máscara de trébol ni el pie desenfocado de las fotos; se ven un poco más simples.

## Estructura

| Archivo | Qué hace |
|---|---|
| `App.tsx` | Pantallas Hoy, Guardados y Ajustes, y la barra de abajo |
| `src/Detalle.tsx` | La nota abierta: Resumen, Leer y Fuentes |
| `src/piezas.tsx` | Iconos, vidrio, foto con pie desenfocado, trébol, botones |
| `src/datos.ts` | Traer la edición, token, guardados y preferencias |
| `src/tema.ts` | Colores, fuentes y temas (los de `design/README.md`) |
| `assets/temas/` | Fotos de respaldo por tema, para notas sin imagen (ver `design/prototipo-2-nenufar/CREDITOS.md`) |
