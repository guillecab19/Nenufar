// Motor de voz natural de Nenúfar: Piper (código abierto, licencia MIT) corriendo dentro del navegador.
// Se carga solo en la versión web y fuera del empaquetador de la app.
//
// - Las voces se bajan una vez y quedan guardadas en el teléfono (Cache Storage).
//   Primero se buscan en este mismo sitio (scripts/voces.mjs las copia al publicar,
//   partidas en pedazos); si no están, desde Hugging Face (repositorio oficial de Piper
//   y una réplica de respaldo).
// - Todo lo demás vive en esta carpeta y se sirve desde el mismo sitio:
//   piper_phonemize.js        de @mintplex-labs/piper-tts-web 1.0.5 (MIT)
//   piper_phonemize.wasm/.data de @diffusionstudio/piper-wasm 1.0.0 (MIT; datos de espeak-ng, GPL-3.0)
//   ort.wasm.min.js y ort-wasm*.wasm de onnxruntime-web 1.18.0 (MIT, Microsoft)

import { createPiperPhonemize } from './piper_phonemize.js';
import * as ort from './ort.wasm.min.js';

const AQUI = new URL('./', import.meta.url).href;
const PIPER_WASM = AQUI + 'piper_phonemize';
// Lugares donde buscar las voces, en orden
const ORIGENES = [
  'https://huggingface.co/rhasspy/piper-voices/resolve/main',
  'https://huggingface.co/diffusionstudio/piper-voices/resolve/main',
];
const CACHE = 'nenufar-voces-v1';

export const VOCES = {
  'es_AR-daniela-high': { nombre: 'Daniela', ruta: 'es/es_AR/daniela/high/es_AR-daniela-high.onnx' },
  'es_MX-claude-high': { nombre: 'Claude', ruta: 'es/es_MX/claude/high/es_MX-claude-high.onnx' },
};

ort.env.wasm.wasmPaths = AQUI;
// Sin aislamiento de origen no hay hilos: se usa uno solo
ort.env.wasm.numThreads = 1;

// Clave fija para guardar cada voz, venga del origen que venga
const claveModelo = (id) => `https://nenufar.voces/${VOCES[id].ruta}`;

// Error con una explicación corta de qué falló, para mostrar en la app
function falla(que, detalle) {
  const e = new Error(`${que} (${detalle})`);
  e.nenufar = true;
  return e;
}

async function pedir(url, que) {
  let res;
  try {
    res = await fetch(url);
  } catch (e) {
    throw falla(que, 'sin conexión o bloqueado');
  }
  if (!res.ok) throw falla(que, `error ${res.status}`);
  return res;
}

// Descarga con progreso; guarda en Cache Storage para la próxima vez.
// urls: una o varias direcciones posibles, se prueban en orden.
async function bajar(clave, urls, que, alProgreso) {
  const cache = await caches.open(CACHE);
  const guardada = await cache.match(clave);
  if (guardada) return guardada.arrayBuffer();
  let res;
  let error;
  for (const url of [].concat(urls)) {
    try {
      res = await pedir(url, que);
      break;
    } catch (e) {
      error = e;
    }
  }
  if (!res) throw error;
  const total = +(res.headers.get('Content-Length') || 0);
  const lector = res.body && res.body.getReader();
  if (!lector) {
    const buf = await res.arrayBuffer();
    await guardar(cache, clave, buf);
    return buf;
  }
  const partes = [];
  let recibido = 0;
  for (;;) {
    let paso;
    try {
      paso = await lector.read();
    } catch (e) {
      throw falla(que, 'se cortó la descarga');
    }
    const { done, value } = paso;
    if (done) break;
    partes.push(value);
    recibido += value.length;
    if (alProgreso && total) alProgreso(recibido / total);
  }
  const blob = new Blob(partes);
  partes.length = 0;
  const buf = await blob.arrayBuffer();
  await guardar(cache, clave, buf);
  return buf;
}

// Si el teléfono no deja guardar (poco espacio), la voz igual funciona esta vez
async function guardar(cache, clave, buf) {
  try {
    await cache.put(clave, new Response(buf, { headers: { 'Content-Type': 'application/octet-stream' } }));
  } catch (e) {
    console.warn('No se pudo guardar', clave, e);
  }
}

const urlsModelo = (id, ext = '') => ORIGENES.map((o) => `${o}/${VOCES[id].ruta}${ext}`);
const LOCAL = AQUI + 'modelos/';

// JSON de este sitio, o null si no está (el sitio devuelve la página de la app para lo que no existe)
async function jsonLocal(url) {
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok || (r.headers.get('Content-Type') || '').includes('html')) return null;
    const buf = await r.arrayBuffer();
    return { buf, datos: JSON.parse(new TextDecoder().decode(buf)) };
  } catch {
    return null;
  }
}

// La voz copiada en este sitio, en partes. null si no está.
async function modeloLocal(id, que, alProgreso) {
  const indice = await jsonLocal(`${LOCAL}${id}.partes.json`);
  if (!indice || !indice.datos.partes) return null;
  const { partes, bytes } = indice.datos;
  const todo = new Uint8Array(bytes);
  let recibido = 0;
  for (let i = 0; i < partes; i++) {
    const res = await pedir(`${LOCAL}${id}.onnx.${i}`, que);
    const lector = res.body.getReader();
    for (;;) {
      let paso;
      try {
        paso = await lector.read();
      } catch (e) {
        throw falla(que, 'se cortó la descarga');
      }
      if (paso.done) break;
      if (recibido + paso.value.length > bytes) throw falla(que, 'llegó dañada');
      todo.set(paso.value, recibido);
      recibido += paso.value.length;
      if (alProgreso) alProgreso(recibido / bytes);
    }
  }
  if (recibido !== bytes) throw falla(que, 'llegó incompleta');
  return todo.buffer;
}

// Busca primero lo guardado, después este sitio, después Hugging Face
async function bajarVoz(id, que, alProgreso) {
  const cache = await caches.open(CACHE);
  const clave = claveModelo(id);
  const guardada = await cache.match(clave);
  if (guardada) return guardada.arrayBuffer();
  const local = await modeloLocal(id, que, alProgreso);
  if (local) {
    await guardar(cache, clave, local);
    return local;
  }
  return bajar(clave, urlsModelo(id), que, alProgreso);
}

async function bajarConfig(id, que) {
  const cache = await caches.open(CACHE);
  const clave = claveModelo(id) + '.json';
  const guardada = await cache.match(clave);
  if (guardada) return guardada.arrayBuffer();
  const local = await jsonLocal(`${LOCAL}${id}.onnx.json`);
  if (local) {
    await guardar(cache, clave, local.buf);
    return local.buf;
  }
  return bajar(clave, urlsModelo(id, '.json'), que);
}

export async function descargada(id) {
  try {
    const cache = await caches.open(CACHE);
    return !!(await cache.match(claveModelo(id))) && !!(await cache.match(claveModelo(id) + '.json'));
  } catch {
    return false;
  }
}

export async function borrar(id) {
  const cache = await caches.open(CACHE);
  await cache.delete(claveModelo(id));
  await cache.delete(claveModelo(id) + '.json');
  if (estado.id === id) estado = { id: null };
}

let piperWasm = null;
let piperData = null;
let estado = { id: null }; // { id, sesion, config }
let preparando = null;

// Deja lista la voz (la baja si hace falta). alProgreso recibe de 0 a 1.
export function preparar(id, alProgreso) {
  if (estado.id === id) return Promise.resolve();
  if (preparando && preparando.id === id) return preparando.promesa;
  const promesa = (async () => {
    const nombre = VOCES[id].nombre;
    // Primero lo chico: si algo falla, se sabe enseguida
    const configBuf = await bajarConfig(id, `No encontré la voz ${nombre}`);
    const [wasm, data] = await Promise.all([
      piperWasm || bajar(PIPER_WASM + '.wasm', PIPER_WASM + '.wasm', 'No se pudo bajar el lector de español'),
      piperData || bajar(PIPER_WASM + '.data', PIPER_WASM + '.data', 'No se pudo bajar el diccionario de español'),
    ]);
    piperWasm = wasm;
    piperData = data;
    const modelo = await bajarVoz(id, `No se pudo bajar la voz ${nombre}`, alProgreso);
    let config;
    try {
      config = JSON.parse(new TextDecoder().decode(configBuf));
    } catch (e) {
      await borrar(id);
      throw falla(`La voz ${nombre} llegó dañada`, 'probá de nuevo');
    }
    let sesion;
    try {
      sesion = await ort.InferenceSession.create(new Uint8Array(modelo), { executionProviders: ['wasm'] });
    } catch (e) {
      throw falla('El teléfono no pudo arrancar la voz', String((e && e.message) || e).slice(0, 80));
    }
    estado = { id, sesion, config };
  })();
  preparando = { id, promesa };
  promesa.finally(() => {
    if (preparando && preparando.promesa === promesa) preparando = null;
  });
  return promesa;
}

// Texto a fonemas con espeak-ng (una instancia nueva por frase, como pide piper_phonemize)
function fonemas(texto, vozEspeak) {
  return new Promise((resolver, fallar) => {
    let listo = false;
    createPiperPhonemize({
      wasmBinary: piperWasm,
      getPreloadedPackage: () => piperData,
      print: (linea) => {
        if (listo) return;
        try {
          listo = true;
          resolver(JSON.parse(linea).phoneme_ids);
        } catch (e) {
          fallar(e);
        }
      },
      printErr: () => {},
      locateFile: (archivo) => (archivo.endsWith('.wasm') ? PIPER_WASM + '.wasm' : PIPER_WASM + '.data'),
    })
      .then((m) => m.callMain(['-l', vozEspeak, '--input', JSON.stringify([{ text: texto }]), '--espeak_data', '/espeak-ng-data']))
      .catch(fallar);
  });
}

function aWav(pcm, frecuencia) {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const txt = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  txt(0, 'RIFF');
  v.setUint32(4, 36 + pcm.length * 2, true);
  txt(8, 'WAVE');
  txt(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, frecuencia, true);
  v.setUint32(28, frecuencia * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  txt(36, 'data');
  v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

// Genera el audio de un texto corto (una o dos oraciones). Devuelve un Blob WAV.
export async function sintetizar(texto) {
  if (!estado.id) throw new Error('La voz no está lista');
  const { sesion, config } = estado;
  const ids = await fonemas(texto.trim(), config.espeak.voice);
  const inf = config.inference || {};
  const feeds = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale ?? 0.667, inf.length_scale ?? 1, inf.noise_w ?? 0.8]), [3]),
  };
  if (config.speaker_id_map && Object.keys(config.speaker_id_map).length) {
    feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
  }
  const { output } = await sesion.run(feeds);
  return aWav(output.data, config.audio.sample_rate);
}

// Igual que sintetizar, pero devuelve el audio crudo (16 bits) para armar audiolibros
export async function sintetizarPcm(texto) {
  if (!estado.id) throw new Error('La voz no está lista');
  const { sesion, config } = estado;
  const ids = await fonemas(texto.trim(), config.espeak.voice);
  const inf = config.inference || {};
  const feeds = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale ?? 0.667, inf.length_scale ?? 1, inf.noise_w ?? 0.8]), [3]),
  };
  if (config.speaker_id_map && Object.keys(config.speaker_id_map).length) {
    feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
  }
  const { output } = await sesion.run(feeds);
  const datos = output.data;
  const pcm = new Int16Array(datos.length);
  for (let i = 0; i < datos.length; i++) {
    const s = Math.max(-1, Math.min(1, datos[i]));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return { pcm, frecuencia: config.audio.sample_rate };
}
