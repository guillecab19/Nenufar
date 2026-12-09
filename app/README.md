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
- Las notas ya leídas se ven más tenues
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

Con esa última regla, las ediciones de noticias (que solo tocan `data/`) no vuelven a publicar el sitio: la app trae las notas sola desde GitHub. La edición de muestra que va dentro del sitio no lleva los textos completos, solo títulos y resúmenes, porque la dirección del sitio es pública (aunque no aparece en buscadores).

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
