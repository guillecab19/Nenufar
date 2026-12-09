import { Platform } from 'react-native';

// Voces naturales con Piper (solo en la versión web). El motor vive en public/voz/motor.js
// y se carga en el momento, fuera del empaquetador de la app.

export const PREFIJO = 'piper:';
export const VOCES_PIPER = [
  { id: 'es_AR-daniela-high', nombre: 'Daniela', detalle: 'Argentina · voz natural', mb: 63 },
  { id: 'es_MX-claude-high', nombre: 'Claude', detalle: 'México · voz natural', mb: 63 },
];

export const esPiper = (vozId: string) => vozId.startsWith(PREFIJO);
export const idPiper = (vozId: string) => vozId.slice(PREFIJO.length);
export const hayPiper = () => Platform.OS === 'web' && typeof window !== 'undefined' && 'caches' in window && typeof WebAssembly !== 'undefined';

type Motor = {
  preparar: (id: string, alProgreso?: (p: number) => void) => Promise<void>;
  sintetizar: (texto: string) => Promise<Blob>;
  descargada: (id: string) => Promise<boolean>;
  borrar: (id: string) => Promise<void>;
};

let motor: Promise<Motor> | null = null;
export function cargarMotor(): Promise<Motor> {
  if (!motor) {
    // import() con una dirección armada en el momento, para que el empaquetador no lo toque
    const importar = new Function('u', 'return import(u)') as (u: string) => Promise<Motor>;
    motor = importar(`${window.location.origin}/voz/motor.js`).catch(() => {
      motor = null;
      throw new Error('No se pudo cargar el motor de voz (revisá la conexión)');
    });
  }
  return motor;
}

// Un solo reproductor, "destrabado" con un toque: el iPhone solo deja sonar audio
// que empezó con un toque, y después permite cambiarle el contenido.
let reproductor: HTMLAudioElement | null = null;
let urlActual = '';

function silencio(): string {
  const n = 800;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const txt = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  txt(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  txt(8, 'WAVE');
  txt(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 16000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  txt(36, 'data');
  v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

// Llamar siempre dentro del toque del usuario
export function destrabar() {
  if (!reproductor) {
    reproductor = document.createElement('audio');
    reproductor.setAttribute('playsinline', '');
    reproductor.preload = 'auto';
  }
  reproductor.src = silencio();
  reproductor.play().catch(() => {});
  return reproductor;
}

export function pausar() {
  reproductor?.pause();
}

export function seguir() {
  reproductor?.play().catch(() => {});
}

export function cortar() {
  if (reproductor) {
    reproductor.pause();
    reproductor.onended = null;
    reproductor.onerror = null;
  }
}

// Reproduce un audio y espera a que termine
export function sonar(blob: Blob, velocidad: number): Promise<void> {
  const a = reproductor;
  if (!a) return Promise.reject(new Error('sin reproductor'));
  if (urlActual) URL.revokeObjectURL(urlActual);
  urlActual = URL.createObjectURL(blob);
  return new Promise((resolver, fallar) => {
    a.onended = () => resolver();
    a.onerror = () => fallar(new Error('No se pudo reproducir'));
    a.src = urlActual;
    a.playbackRate = velocidad;
    a.defaultPlaybackRate = velocidad;
    a.play().catch(fallar);
  });
}

// Corta un párrafo en frases cortas: así empieza a sonar antes
export function enFrases(parrafo: string, max = 220): string[] {
  const oraciones = parrafo.match(/[^.!?…]+[.!?…]+["»”)]*\s*|[^.!?…]+$/g) ?? [parrafo];
  const res: string[] = [];
  let actual = '';
  for (const o of oraciones) {
    if ((actual + o).length > max && actual) {
      res.push(actual.trim());
      actual = '';
    }
    if (o.length > max) {
      // Oración muy larga: cortar en comas
      for (const parte of o.split(/(?<=[,;:])\s+/)) {
        if ((actual + parte).length > max && actual) {
          res.push(actual.trim());
          actual = '';
        }
        actual += parte + ' ';
      }
    } else actual += o;
  }
  if (actual.trim()) res.push(actual.trim());
  return res;
}

// Texto corto para mostrar cuando algo falla con la voz natural
export function motivo(e: unknown): string {
  const m = e instanceof Error ? e.message : '';
  return m && m.length < 140 ? m : 'No se pudo usar la voz natural';
}
