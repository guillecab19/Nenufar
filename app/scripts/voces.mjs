// Copia las voces naturales (Piper) dentro de la versión web, para que el teléfono
// las baje del mismo sitio de Nenúfar y no de Hugging Face.
// Corre después de "expo export", en la compilación de Cloudflare (que tiene internet).
// Cloudflare acepta archivos de hasta 25 MiB: cada voz se parte en pedazos de 20 MiB.
// Si algo falla, avisa y sigue: la app vuelve a bajar la voz de Hugging Face como antes.
import { mkdir, writeFile } from 'node:fs/promises';

const ORIGENES = process.env.VOCES_ORIGEN
  ? [process.env.VOCES_ORIGEN]
  : ['https://huggingface.co/rhasspy/piper-voices/resolve/main', 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main'];
const VOCES = {
  'es_AR-daniela-high': 'es/es_AR/daniela/high/es_AR-daniela-high.onnx',
  'es_MX-claude-high': 'es/es_MX/claude/high/es_MX-claude-high.onnx',
};
const PEDAZO = Number(process.env.VOCES_PEDAZO) || 20 * 1024 * 1024; // VOCES_PEDAZO: solo para pruebas
const DESTINO = new URL('../dist/voz/modelos/', import.meta.url);

async function traer(ruta) {
  let ultimo;
  for (const o of ORIGENES) {
    try {
      const r = await fetch(`${o}/${ruta}`, { signal: AbortSignal.timeout(180000) });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      ultimo = `error ${r.status}`;
    } catch (e) {
      ultimo = e.message;
    }
  }
  throw new Error(`${ruta}: ${ultimo}`);
}

await mkdir(DESTINO, { recursive: true });
for (const [id, ruta] of Object.entries(VOCES)) {
  try {
    const config = await traer(`${ruta}.json`);
    JSON.parse(config.toString('utf8'));
    const modelo = await traer(ruta);
    const partes = Math.ceil(modelo.length / PEDAZO);
    for (let i = 0; i < partes; i++) await writeFile(new URL(`${id}.onnx.${i}`, DESTINO), modelo.subarray(i * PEDAZO, (i + 1) * PEDAZO));
    await writeFile(new URL(`${id}.onnx.json`, DESTINO), config);
    await writeFile(new URL(`${id}.partes.json`, DESTINO), JSON.stringify({ partes, bytes: modelo.length }));
    console.log(`Voz ${id}: ${(modelo.length / 1048576).toFixed(1)} MB en ${partes} partes`);
  } catch (e) {
    console.warn(`No pude incluir la voz ${id} (${e.message}). La app la bajará de Hugging Face.`);
  }
}
