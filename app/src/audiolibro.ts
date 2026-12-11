// Audiolibro: la voz natural arma el audio de cada capítulo POR ADELANTADO, en segundo plano,
// y lo guarda en el teléfono junto con el segundo en que empieza cada frase.
// Así se escucha como un audio continuo (sin cortes entre frases), con línea de tiempo,
// retroceder/adelantar de a segundos, controles en la pantalla bloqueada y el texto sincronizado.
//
// - Cada capítulo se parte en "tramos" de unos 40 segundos. Se arma primero el tramo donde
//   empezás a escuchar, después los que siguen y los próximos capítulos (unos 30 minutos de reserva).
// - Cuando un capítulo está completo, suena como un único archivo.
// - Se guardan solo unos capítulos: los ya escuchados se borran para no llenar el teléfono.

import { audioBorrar, audioGuardar, audioLeer } from './biblioteca';
import * as piper from './piper';

export const BLOQUES = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, dd, dt, figcaption, pre';
export const limpio = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();

// Párrafos "hoja" de un capítulo (sin otros bloques adentro), en orden
export function hojasDe(doc: Document): HTMLElement[] {
  const cuerpo = doc.body ?? doc.documentElement;
  return (Array.from(cuerpo.querySelectorAll(BLOQUES)) as HTMLElement[]).filter((el) => !el.querySelector(BLOQUES) && limpio(el.textContent));
}

const CARACTERES_POR_TRAMO = 650; // unos 40 segundos de voz
const RESERVA_SEGUNDOS = 30 * 60; // cuánto audio se deja listo por delante
const PAUSA_FRASE = 0.28; // silencio entre frases (segundos)
const PAUSA_PARRAFO = 0.6; // silencio entre párrafos

// ——— La voz, en segundo plano ———

type Pcm = { pcm: Int16Array; frecuencia: number };
type Pedido = { resolver: (v: Pcm | void) => void; fallar: (e: Error) => void; progreso?: (p: number) => void };

let obrero: Worker | null = null;
let obreroFalla = false;
let pedidos = new Map<number, Pedido>();
let siguienteId = 1;

function conObrero(): Worker | null {
  if (obreroFalla || typeof Worker === 'undefined') return null;
  if (!obrero) {
    try {
      obrero = new Worker(`${window.location.origin}/voz/obrero.js`, { type: 'module' });
      obrero.onmessage = (e) => {
        const { id, progreso, ok, error, pcm, frecuencia } = e.data;
        const p = pedidos.get(id);
        if (!p) return;
        if (progreso !== undefined) return p.progreso?.(progreso);
        pedidos.delete(id);
        if (error) p.fallar(Object.assign(new Error(error), { nenufar: true }));
        else if (ok) p.resolver(pcm ? { pcm, frecuencia } : undefined);
      };
      obrero.onerror = () => {
        // Si el teléfono no puede correr la voz en segundo plano, se usa la pantalla principal
        obreroFalla = true;
        obrero = null;
        pedidos.forEach((p) => p.fallar(new Error('reintentar')));
        pedidos = new Map();
      };
    } catch {
      obreroFalla = true;
      return null;
    }
  }
  return obrero;
}

function pedir(que: string, args: unknown[], progreso?: (p: number) => void): Promise<Pcm | void> {
  const o = conObrero();
  if (!o) return Promise.reject(new Error('reintentar'));
  const id = siguienteId++;
  return new Promise((resolver, fallar) => {
    pedidos.set(id, { resolver, fallar, progreso });
    o.postMessage({ id, que, args });
  });
}

let preparada = '';
async function prepararVoz(vozId: string, progreso?: (p: number) => void) {
  const id = piper.idPiper(vozId);
  if (preparada === id) return;
  try {
    await pedir('preparar', [id], progreso);
  } catch {
    // Si la voz no arranca en segundo plano, se prueba en la pantalla principal
    obreroFalla = true;
    obrero?.terminate();
    obrero = null;
    const m = await piper.cargarMotor();
    await m.preparar(id, progreso);
  }
  preparada = id;
}

// Para pruebas automáticas: una voz falsa que no necesita el modelo
const vozDePrueba = () => (window as unknown as { __nenufarSintetizar?: (t: string) => Promise<Pcm> }).__nenufarSintetizar;

async function sintetizarPcm(vozId: string, texto: string): Promise<Pcm> {
  const falso = vozDePrueba();
  if (falso) return falso(texto);
  try {
    return (await pedir('pcm', [texto])) as Pcm;
  } catch (e) {
    if ((e as Error).message !== 'reintentar') throw e;
    const m = (await piper.cargarMotor()) as unknown as { preparar: (id: string) => Promise<void>; sintetizarPcm: (t: string) => Promise<Pcm> };
    await m.preparar(piper.idPiper(vozId));
    return m.sintetizarPcm(texto);
  }
}

// Mide cuánto tarda el teléfono en armar audio: devuelve segundos de trabajo por segundo de voz
export async function medirVelocidad(vozId: string, progreso?: (p: number) => void): Promise<number> {
  if (!vozDePrueba()) await prepararVoz(vozId, progreso);
  const texto =
    'El agua quieta del estanque reflejaba el cielo de la tarde, mientras las hojas del nenúfar se abrían despacio. Nadie las apuraba: tenían todo el tiempo del mundo.';
  await sintetizarPcm(vozId, 'Hola.'); // la primera vez siempre tarda más
  const t0 = performance.now();
  const { pcm, frecuencia } = await sintetizarPcm(vozId, texto);
  return (performance.now() - t0) / 1000 / (pcm.length / frecuencia);
}

// ——— WAV ———

function cabeceraWav(bytes: number, frecuencia: number): ArrayBuffer {
  const buf = new ArrayBuffer(44);
  const v = new DataView(buf);
  const txt = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  txt(0, 'RIFF');
  v.setUint32(4, 36 + bytes, true);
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
  v.setUint32(40, bytes, true);
  return buf;
}

// ——— Plan de cada capítulo ———

type Frase = { b: number; texto: string };
type Plan = { frases: Frase[]; tramos: { desde: number; hasta: number; chars: number }[] };
// Índice guardado: duración de cada tramo (null si falta) y dónde empieza cada frase dentro de su tramo
type Indice = { firma: string; frecuencia: number; durs: (number | null)[]; tiempos: (number | null)[] };

export type EstadoAudio = 'quieto' | 'preparando' | 'sonando' | 'pausa';
export type Info = {
  estado: EstadoAudio;
  seccion: number;
  bloque: number; // párrafo que suena (índice entre los párrafos del capítulo)
  caracter: number; // dónde empieza, dentro de ese párrafo, la frase que suena
  tiempo: number; // segundos desde el principio del capítulo
  duracion: number; // duración del capítulo (estimada si falta armar algo)
  estimada: boolean;
  listoHasta: number; // segundos del capítulo ya armados sin cortes desde donde suena
  progreso: number; // descarga de la voz, 0 a 1
  aviso: string;
};

type Eventos = {
  alCambiar: (i: Info) => void;
  // Cambió el capítulo que suena (para que el lector lo muestre)
  alCapitulo: (seccion: number) => void;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LibroEpub = any;

export class Audiolibro {
  private planes = new Map<number, Promise<Plan>>();
  private indices = new Map<number, Indice>();
  private blobs = new Map<string, Blob>(); // tramos leídos o recién armados
  private audio: HTMLAudioElement;
  private url = '';
  private modo: { seccion: number; tramo: number | 'todo'; base: number } | null = null; // qué está cargado en el reproductor
  private cerrado = false;
  private generando = false;
  private quiereSonar = false;
  private esperando: { seccion: number; frase: number } | null = null;
  private charsPorSeg = 14; // se ajusta con lo que se va armando
  private info: Info = { estado: 'quieto', seccion: -1, bloque: -1, caracter: 0, tiempo: 0, duracion: 0, estimada: true, listoHasta: 0, progreso: 0, aviso: '' };
  private frase = -1;
  private velocidad = 1;

  constructor(
    private libroId: string,
    private vozId: string,
    private libro: LibroEpub,
    private titulo: string,
    private autor: string,
    private ev: Eventos,
  ) {
    this.audio = document.createElement('audio');
    this.audio.setAttribute('playsinline', '');
    this.audio.preload = 'auto';
    this.audio.addEventListener('timeupdate', () => this.alAvanzar());
    this.audio.addEventListener('ended', () => this.alTerminar());
    this.audio.addEventListener('pause', () => {
      if (!this.audio.ended && this.info.estado === 'sonando' && !this.cambiando) this.poner({ estado: 'pausa' });
    });
    this.audio.addEventListener('play', () => this.info.estado === 'pausa' && this.poner({ estado: 'sonando' }));
    this.controlesDelSistema();
  }
  private cambiando = false;
  private clave = (s: number, n?: number) => `${this.libroId}|${piper.idPiper(this.vozId)}|${s}${n === undefined ? '' : `|${n}`}`;

  private poner(cambio: Partial<Info>) {
    this.info = { ...this.info, ...cambio };
    this.ev.alCambiar(this.info);
  }

  // Siempre dentro de un toque: el iPhone solo deja sonar audio que empezó con un toque
  destrabar() {
    if (!this.audio.paused) return; // ya está sonando: ya quedó habilitado
    const n = 800;
    this.cambiando = true;
    this.modo = null;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(new Blob([cabeceraWav(n * 2, 8000), new ArrayBuffer(n * 2)], { type: 'audio/wav' }));
    this.audio.src = this.url;
    this.audio.play().catch(() => {});
    this.cambiando = false;
  }

  // ——— Texto ———

  plan(s: number): Promise<Plan> {
    let p = this.planes.get(s);
    if (!p) {
      p = (async () => {
        const seccion = this.libro.spine.get(s);
        if (!seccion) return { frases: [], tramos: [] };
        const raiz = await seccion.load(this.libro.load.bind(this.libro));
        const doc: Document = raiz.ownerDocument ?? raiz;
        const frases: Frase[] = [];
        hojasDe(doc).forEach((el, b) => piper.enFrases(limpio(el.textContent)).forEach((texto) => texto.trim() && frases.push({ b, texto })));
        const tramos: Plan['tramos'] = [];
        let desde = 0;
        let chars = 0;
        frases.forEach((f, k) => {
          chars += f.texto.length;
          if (chars >= CARACTERES_POR_TRAMO || k === frases.length - 1) {
            tramos.push({ desde, hasta: k + 1, chars });
            desde = k + 1;
            chars = 0;
          }
        });
        return { frases, tramos };
      })();
      this.planes.set(s, p);
    }
    return p;
  }

  private async indice(s: number): Promise<Indice> {
    const ya = this.indices.get(s);
    if (ya) return ya;
    const plan = await this.plan(s);
    const firma = `${plan.frases.length}:${plan.tramos.length}`;
    let ind = await audioLeer<Indice>(this.clave(s)).catch(() => null);
    if (!ind || ind.firma !== firma) ind = { firma, frecuencia: 22050, durs: plan.tramos.map(() => null), tiempos: plan.frases.map(() => null) };
    this.indices.set(s, ind);
    return ind;
  }

  private async tramoBlob(s: number, n: number): Promise<Blob | null> {
    const k = this.clave(s, n);
    const ya = this.blobs.get(k);
    if (ya) return ya;
    const b = await audioLeer<Blob>(k).catch(() => null);
    if (b) this.blobs.set(k, b);
    return b;
  }

  // Duración de un tramo: la real si ya está armado, si no una estimación
  private dur(plan: Plan, ind: Indice, n: number) {
    return ind.durs[n] ?? plan.tramos[n].chars / this.charsPorSeg;
  }

  // ——— Armado (en segundo plano) ———

  // Qué falta armar, en orden: desde donde se escucha hacia adelante, hasta tener la reserva
  private async pendientes(): Promise<{ s: number; n: number } | null> {
    const s0 = this.info.seccion;
    if (s0 < 0) return null;
    let reserva = 0;
    for (let s = s0, vueltas = 0; vueltas < 12; s++, vueltas++) {
      const plan = await this.plan(s);
      if (s !== s0 && !this.libro.spine.get(s)) return null;
      if (!plan.tramos.length) continue;
      const ind = await this.indice(s);
      const n0 = s === s0 ? this.tramoDeFrase(plan, Math.max(0, this.esperando?.seccion === s ? this.esperando.frase : this.frase)) : 0;
      for (let n = n0; n < plan.tramos.length; n++) {
        if (ind.durs[n] === null) return { s, n };
        reserva += ind.durs[n] ?? 0;
        if (reserva > RESERVA_SEGUNDOS) return null;
      }
    }
    return null;
  }

  private tramoDeFrase(plan: Plan, k: number) {
    const n = plan.tramos.findIndex((t) => k >= t.desde && k < t.hasta);
    return n < 0 ? 0 : n;
  }

  private async armar() {
    if (this.generando || this.cerrado) return;
    this.generando = true;
    try {
      if (!vozDePrueba()) await prepararVoz(this.vozId, (p) => this.poner({ progreso: p }));
      this.poner({ progreso: 1 });
      for (;;) {
        if (this.cerrado) break;
        const t = await this.pendientes();
        if (!t) break;
        await this.armarTramo(t.s, t.n);
      }
    } catch (e) {
      this.poner({ aviso: `${piper.motivo(e)}. Probá de nuevo o elegí otra voz en Ajustes.`, estado: this.info.estado === 'preparando' ? 'quieto' : this.info.estado });
    } finally {
      this.generando = false;
    }
  }

  private async armarTramo(s: number, n: number) {
    const plan = await this.plan(s);
    const ind = await this.indice(s);
    const { desde, hasta } = plan.tramos[n];
    const partes: Int16Array[] = [];
    let muestras = 0;
    let frecuencia = ind.frecuencia;
    const tiempos: number[] = [];
    let trabajo = 0;
    for (let k = desde; k < hasta; k++) {
      if (this.cerrado) return;
      const t0 = performance.now();
      const r = await sintetizarPcm(this.vozId, plan.frases[k].texto);
      trabajo += performance.now() - t0;
      frecuencia = r.frecuencia;
      tiempos.push(muestras / frecuencia);
      partes.push(r.pcm);
      muestras += r.pcm.length;
      const pausa = k + 1 < plan.frases.length && plan.frases[k + 1].b !== plan.frases[k].b ? PAUSA_PARRAFO : PAUSA_FRASE;
      const silencio = new Int16Array(Math.round(pausa * frecuencia));
      partes.push(silencio);
      muestras += silencio.length;
    }
    const blob = new Blob(partes as BlobPart[]);
    const dur = muestras / frecuencia;
    this.charsPorSeg = this.charsPorSeg * 0.6 + (plan.tramos[n].chars / dur) * 0.4;
    this.blobs.set(this.clave(s, n), blob);
    ind.frecuencia = frecuencia;
    ind.durs[n] = dur;
    tiempos.forEach((t, i) => (ind.tiempos[desde + i] = t));
    await audioGuardar(this.clave(s, n), blob).catch(() => {});
    await audioGuardar(this.clave(s), ind).catch(() => {});
    this.ritmo = trabajo / 1000 / dur;
    this.alArmar(s);
  }
  private ultimoArmado = 0;
  ritmo = 0; // segundos de trabajo por segundo de voz (menos de 1: más rápido que la lectura)

  // Algo nuevo quedó listo: si se estaba esperando, arranca
  private alArmar(s: number) {
    if (this.esperando && this.esperando.seccion === s) {
      const { seccion, frase } = this.esperando;
      void this.cargar(seccion, frase, true);
    } else this.actualizarReserva();
  }

  // ——— Reproducción ———

  // Empezar a escuchar el capítulo s desde la frase k
  async escuchar(s: number, frase: number) {
    this.destrabar();
    this.quiereSonar = true;
    this.poner({ aviso: '' });
    if (s !== this.info.seccion) this.limpiarViejos(s);
    await this.cargar(s, frase, true);
  }

  async escucharDesdeBloque(s: number, bloque: number) {
    this.destrabar();
    const plan = await this.plan(s);
    const k = plan.frases.findIndex((f) => f.b >= bloque);
    return this.escuchar(s, Math.max(0, k));
  }

  // Pone en el reproductor el audio que contiene la frase k (o espera a que se arme)
  private async cargar(s: number, k: number, sonar: boolean, offsetExtra = 0): Promise<void> {
    const plan = await this.plan(s);
    if (!plan.frases.length) return this.siguienteCapitulo(s);
    const ind = await this.indice(s);
    const n = this.tramoDeFrase(plan, k);
    this.frase = k;
    this.poner({ seccion: s });
    if (ind.durs[n] === null) {
      this.esperando = { seccion: s, frase: k };
      this.poner({ estado: 'preparando', bloque: plan.frases[k].b, caracter: 0 });
      this.cambiando = true;
      this.audio.pause();
      this.cambiando = false;
      void this.armar();
      return;
    }
    this.esperando = null;
    const offset = (ind.tiempos[k] ?? 0) + offsetExtra;
    const completo = ind.durs.every((d) => d !== null);
    let blob: Blob;
    let base = 0;
    if (completo) {
      const todos = await Promise.all(plan.tramos.map((_, i) => this.tramoBlob(s, i)));
      if (todos.some((b) => !b)) return this.rearmar(s, k);
      const bytes = todos.reduce((a, b) => a + (b as Blob).size, 0);
      blob = new Blob([cabeceraWav(bytes, ind.frecuencia), ...(todos as Blob[])], { type: 'audio/wav' });
      for (let i = 0; i < n; i++) base += ind.durs[i] ?? 0;
      this.modo = { seccion: s, tramo: 'todo', base: 0 };
    } else {
      const b = await this.tramoBlob(s, n);
      if (!b) return this.rearmar(s, k);
      blob = new Blob([cabeceraWav(b.size, ind.frecuencia), b], { type: 'audio/wav' });
      for (let i = 0; i < n; i++) base += this.dur(plan, ind, i);
      this.modo = { seccion: s, tramo: n, base };
      base = 0;
    }
    this.cambiando = true;
    const anterior = this.url;
    this.url = URL.createObjectURL(blob);
    this.audio.src = this.url;
    if (anterior) URL.revokeObjectURL(anterior);
    await new Promise<void>((ok) => {
      const listo = () => ok();
      this.audio.addEventListener('loadedmetadata', listo, { once: true });
      setTimeout(listo, 1500);
    });
    try {
      this.audio.currentTime = base + offset;
    } catch {
      // nada
    }
    this.audio.playbackRate = this.velocidad;
    this.cambiando = false;
    if (sonar && this.quiereSonar) {
      await this.audio.play().catch(() => this.poner({ estado: 'pausa' }));
      if (!this.audio.paused) this.poner({ estado: 'sonando' });
    }
    this.alAvanzar();
    void this.armar();
  }

  // Un tramo se perdió (por ejemplo, el teléfono liberó espacio): se vuelve a armar
  private rearmar(s: number, k: number): Promise<void> {
    const ind = this.indices.get(s);
    if (ind) ind.durs = ind.durs.map(() => null);
    return this.cargar(s, k, true);
  }

  private tiempoEnCapitulo(): number {
    if (!this.modo) return 0;
    return this.modo.base + this.audio.currentTime;
  }

  private alAvanzar() {
    if (!this.modo || this.cambiando) return;
    const s = this.modo.seccion;
    const plan = this.planes.get(s);
    const ind = this.indices.get(s);
    if (!plan || !ind) return;
    void plan.then((p) => {
      const t = this.tiempoEnCapitulo();
      // Frase que suena: la última que empezó antes de t
      let ini = 0;
      let k = 0;
      for (let n = 0; n < p.tramos.length; n++) {
        const d = this.dur(p, ind, n);
        if (t < ini + d || n === p.tramos.length - 1) {
          k = p.tramos[n].desde;
          for (let j = p.tramos[n].desde; j < p.tramos[n].hasta; j++) {
            const tj = ind.tiempos[j];
            if (tj !== null && ini + tj <= t + 0.05) k = j;
          }
          break;
        }
        ini += d;
      }
      this.frase = k;
      const duracion = p.tramos.reduce((a, _, n) => a + this.dur(p, ind, n), 0);
      const b = p.frases[k]?.b ?? -1;
      let caracter = 0;
      for (let j = k - 1; j >= 0 && p.frases[j].b === b; j--) caracter += p.frases[j].texto.length + 1;
      this.poner({ tiempo: t, duracion, estimada: ind.durs.some((d) => d === null), bloque: b, caracter });
      this.actualizarReserva();
      this.posicionDelSistema();
      if (!this.generando && Date.now() - this.ultimoArmado > 20000) {
        this.ultimoArmado = Date.now();
        void this.armar();
      }
    });
  }

  // Cuánto hay armado sin cortes desde donde suena
  private actualizarReserva() {
    const s = this.info.seccion;
    const plan = this.planes.get(s);
    const ind = this.indices.get(s);
    if (!plan || !ind) return;
    void plan.then((p) => {
      let fin = 0;
      for (let n = 0; n < p.tramos.length; n++) {
        if (ind.durs[n] === null) {
          if (fin >= this.info.tiempo) break;
          fin += this.dur(p, ind, n);
          continue;
        }
        fin += ind.durs[n] ?? 0;
      }
      if (fin !== this.info.listoHasta) this.poner({ listoHasta: fin });
    });
  }

  private async alTerminar(): Promise<void> {
    if (!this.modo) return;
    const { seccion: s, tramo } = this.modo;
    const plan = await this.plan(s);
    if (tramo !== 'todo' && tramo + 1 < plan.tramos.length) return this.cargar(s, plan.tramos[tramo + 1].desde, true);
    return this.siguienteCapitulo(s);
  }

  private async siguienteCapitulo(s: number): Promise<void> {
    for (let t = s + 1; t < s + 8; t++) {
      if (!this.libro.spine.get(t)) break;
      const plan = await this.plan(t);
      if (!plan.frases.length) continue;
      this.limpiarViejos(t);
      this.ev.alCapitulo(t);
      return this.cargar(t, 0, true);
    }
    this.quiereSonar = false;
    this.poner({ estado: 'quieto' });
  }

  // Borra el audio de capítulos ya escuchados (queda solo el anterior, por si volvés)
  private limpiarViejos(s: number) {
    for (let k = 0; k < s - 1; k++) {
      this.indices.delete(k);
      void audioBorrar(`${this.clave(k)}|`).catch(() => {});
      void audioBorrar(this.clave(k), true).catch(() => {});
      for (const b of [...this.blobs.keys()]) if (b.startsWith(`${this.clave(k)}|`)) this.blobs.delete(b);
    }
  }

  // ——— Controles ———

  alternar() {
    if (this.info.estado === 'sonando') {
      this.quiereSonar = false;
      this.audio.pause();
      this.poner({ estado: 'pausa' });
    } else if (this.info.estado === 'pausa') {
      this.quiereSonar = true;
      this.audio.play().catch(() => {});
      this.poner({ estado: 'sonando' });
    } else if (this.info.estado === 'preparando') {
      this.quiereSonar = !this.quiereSonar;
    }
  }

  // Ir a un segundo del capítulo que suena
  async irA(t: number) {
    if (!this.modo) return;
    const s = this.modo.seccion;
    const plan = await this.plan(s);
    const ind = await this.indice(s);
    const total = plan.tramos.reduce((a, _, n) => a + this.dur(plan, ind, n), 0);
    t = Math.max(0, Math.min(total - 0.2, t));
    let ini = 0;
    for (let n = 0; n < plan.tramos.length; n++) {
      const d = this.dur(plan, ind, n);
      if (t < ini + d || n === plan.tramos.length - 1) {
        const dentro = t - ini;
        if (this.modo.tramo === 'todo' || this.modo.tramo === n) {
          this.audio.currentTime = this.modo.tramo === 'todo' ? t : dentro;
          this.alAvanzar();
          return;
        }
        // Otro tramo: si no está armado se arranca desde su principio
        const k = plan.tramos[n].desde;
        return this.cargar(s, k, !this.audio.paused || this.quiereSonar, ind.durs[n] !== null ? dentro : 0);
      }
      ini += d;
    }
  }

  saltar(segundos: number) {
    return this.irA(this.tiempoEnCapitulo() + segundos);
  }

  setVelocidad(v: number) {
    this.velocidad = v;
    this.audio.playbackRate = v;
  }

  detener() {
    this.quiereSonar = false;
    this.esperando = null;
    this.audio.pause();
    this.poner({ estado: 'quieto' });
  }

  cerrar() {
    this.cerrado = true;
    this.detener();
    if (this.url) URL.revokeObjectURL(this.url);
    this.audio.removeAttribute('src');
    try {
      navigator.mediaSession.metadata = null;
    } catch {
      // nada
    }
  }

  // ——— Pantalla bloqueada y auriculares ———

  capitulo = '';
  private controlesDelSistema() {
    const ms = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
    if (!ms) return;
    const poner = (a: MediaSessionAction, f: MediaSessionActionHandler) => {
      try {
        ms.setActionHandler(a, f);
      } catch {
        // acción no soportada
      }
    };
    poner('play', () => this.info.estado === 'pausa' && this.alternar());
    poner('pause', () => this.info.estado === 'sonando' && this.alternar());
    poner('seekbackward', (d) => void this.saltar(-(d.seekOffset || 10)));
    poner('seekforward', (d) => void this.saltar(d.seekOffset || 30));
    poner('seekto', (d) => d.seekTime !== undefined && void this.irA(d.seekTime));
    poner('nexttrack', () => void this.siguienteCapitulo(this.info.seccion));
  }

  private posicionDelSistema() {
    const ms = navigator.mediaSession;
    if (!ms) return;
    try {
      if (!ms.metadata || ms.metadata.title !== (this.capitulo || this.titulo))
        ms.metadata = new MediaMetadata({ title: this.capitulo || this.titulo, artist: this.autor, album: this.titulo });
      if (this.info.duracion > 0)
        ms.setPositionState({ duration: this.info.duracion, position: Math.min(this.info.tiempo, this.info.duracion), playbackRate: this.velocidad });
    } catch {
      // nada
    }
  }
}

export const hayAudiolibro = (vozId: string) => piper.esPiper(vozId) && piper.hayPiper();
