// Motor de voz natural de Nenúfar: Piper (código abierto, licencia MIT) corriendo dentro del navegador.
// Se carga solo en la versión web y fuera del empaquetador de la app.
//
// - Las voces se bajan una vez desde el repositorio oficial de Piper en Hugging Face
//   y quedan guardadas en el teléfono (Cache Storage).
// - El fonetizador (espeak-ng) y ONNX Runtime se bajan de jsDelivr, que replica npm.
//
// Piezas incluidas en esta carpeta:
//   piper_phonemize.js  de @mintplex-labs/piper-tts-web 1.0.5 (MIT), basado en @diffusionstudio/piper-wasm
//   ort.wasm.min.js     de onnxruntime-web 1.18.0 (MIT, Microsoft)

import { createPiperPhonemize } from './piper_phonemize.js';
import * as ort from './ort.wasm.min.js';

const VOCES_BASE = 'https://huggingface.co/rhasspy/piper-voices/resolve/main';
const PIPER_WASM = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const ORT_WASM = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/';
const CACHE = 'nenufar-voces-v1';

export const VOCES = {
  'es_AR-daniela-high': { nombre: 'Daniela', detalle: 'Argentina · natural', ruta: 'es/es_AR/daniela/high/es_AR-daniela-high.onnx' },
  'es_MX-claude-high': { nombre: 'Claude', detalle: 'México · natural', ruta: 'es/es_MX/claude/high/es_MX-claude-high.onnx' },
};

ort.env.wasm.wasmPaths = ORT_WASM;
// Sin aislamiento de origen no hay hilos: se usa uno solo
ort.env.wasm.numThreads = 1;

const urlModelo = (id) => `${VOCES_BASE}/${VOCES[id].ruta}`;

// Descarga con progreso; guarda en Cache Storage para la próxima vez
async function bajar(url, alProgreso) {
  const cache = await caches.open(CACHE);
  const guardada = await cache.match(url);
  if (guardada) return guardada.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo bajar la voz (${res.status})`);
  const total = +(res.headers.get('Content-Length') || 0);
  const lector = res.body && res.body.getReader();
  if (!lector) {
    const buf = await res.arrayBuffer();
    await cache.put(url, new Response(buf));
    return buf;
  }
  const partes = [];
  let recibido = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    partes.push(value);
    recibido += value.length;
    if (alProgreso && total) alProgreso(recibido / total);
  }
  const blob = new Blob(partes);
  await cache.put(url, new Response(blob, { headers: { 'Content-Type': 'application/octet-stream' } }));
  return blob.arrayBuffer();
}

export async function descargada(id) {
  try {
    const cache = await caches.open(CACHE);
    return !!(await cache.match(urlModelo(id))) && !!(await cache.match(urlModelo(id) + '.json'));
  } catch {
    return false;
  }
}

export async function borrar(id) {
  const cache = await caches.open(CACHE);
  await cache.delete(urlModelo(id));
  await cache.delete(urlModelo(id) + '.json');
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
    const [configBuf, modelo, wasm, data] = await Promise.all([
      bajar(urlModelo(id) + '.json'),
      bajar(urlModelo(id), alProgreso),
      piperWasm || bajar(PIPER_WASM + '.wasm'),
      piperData || bajar(PIPER_WASM + '.data'),
    ]);
    piperWasm = wasm;
    piperData = data;
    const config = JSON.parse(new TextDecoder().decode(configBuf));
    const sesion = await ort.InferenceSession.create(modelo, { executionProviders: ['wasm'] });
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
