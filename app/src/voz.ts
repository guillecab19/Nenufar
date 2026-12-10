import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as piper from './piper';

// Lectura en voz alta con la voz que ya trae el teléfono (gratis, sin servicios externos).
// Prefiere español de Argentina; si el teléfono no la tiene, usa la más cercana.
const PREFERENCIA = ['es-AR', 'es-419', 'es-US', 'es-MX', 'es-CO', 'es-CL', 'es-ES'];
const VELOCIDAD_BASE = 1;
export const VELOCIDADES = [
  { valor: 0.85, nombre: 'Lenta' },
  { valor: 1, nombre: 'Normal' },
  { valor: 1.15, nombre: 'Rápida' },
  { valor: 1.3, nombre: 'Muy rápida' },
];

export type EstadoVoz = 'quieto' | 'cargando' | 'hablando' | 'pausa';

const esWeb = Platform.OS === 'web';
const sintetizador = (): SpeechSynthesis | null => (esWeb && typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

function elegir<T>(voces: T[], idioma: (v: T) => string, local: (v: T) => boolean): T | undefined {
  const norm = (s: string) => s.replace('_', '-').toLowerCase();
  for (const pref of PREFERENCIA) {
    const candidatas = voces.filter((v) => norm(idioma(v)) === pref.toLowerCase());
    const buena = candidatas.find(local) ?? candidatas[0];
    if (buena) return buena;
  }
  return voces.find((v) => norm(idioma(v)).startsWith('es'));
}

// En la web las voces se cargan de a poco: se piden al principio y se guardan
let vocesWeb: SpeechSynthesisVoice[] = [];
const s0 = sintetizador();
if (s0) {
  vocesWeb = s0.getVoices();
  s0.addEventListener?.('voiceschanged', () => {
    vocesWeb = s0.getVoices();
  });
}

export type VozInfo = { id: string; nombre: string; idioma: string };

// Voces en español instaladas en el teléfono, para elegir en Ajustes
export async function listarVoces(): Promise<VozInfo[]> {
  const s = sintetizador();
  if (s) {
    for (let i = 0; i < 15 && !vocesWeb.length; i++) {
      await new Promise((r) => setTimeout(r, 100));
      vocesWeb = s.getVoices();
    }
    return vocesWeb
      .filter((v) => v.lang.toLowerCase().startsWith('es'))
      .map((v) => ({ id: v.voiceURI, nombre: v.name, idioma: v.lang }));
  }
  if (esWeb) return [];
  const vs = await Speech.getAvailableVoicesAsync().catch(() => []);
  return vs.filter((v) => v.language.toLowerCase().startsWith('es')).map((v) => ({ id: v.identifier, nombre: v.name, idioma: v.language }));
}

function vozWeb(vozId: string): SpeechSynthesisVoice | undefined {
  if (vozId) {
    const v = vocesWeb.find((x) => x.voiceURI === vozId);
    if (v) return v;
  }
  return elegir(vocesWeb, (v) => v.lang, (v) => v.localService);
}

// Prueba corta para Ajustes (siempre dentro de un toque)
export function probarVoz(vozId: string, velocidad = VELOCIDAD_BASE, alProgreso?: (p: number) => void): Promise<void> | void {
  const texto = 'Hola. Así suena Nenúfar leyendo tus notas.';
  if (piper.esPiper(vozId)) {
    if (!piper.hayPiper()) return;
    piper.destrabar();
    return piper
      .cargarMotor()
      .then(async (m) => {
        await m.preparar(piper.idPiper(vozId), alProgreso);
        await piper.sonar(await m.sintetizar(texto), velocidad);
      });
  }
  const s = sintetizador();
  if (s) {
    limpiar(s);
    const u = new SpeechSynthesisUtterance(texto);
    vivas.push(u);
    const v = vozWeb(vozId);
    if (v) u.voice = v;
    u.lang = v?.lang ?? 'es-MX';
    u.rate = velocidad;
    s.speak(u);
    return;
  }
  if (!esWeb) Speech.speak(texto, { voice: vozId || undefined, language: 'es-AR', rate: velocidad });
}

// Safari a veces enmudece si se cancela justo antes de hablar, y el navegador
// puede descartar frases que nadie referencia: se cancela solo si hace falta y se guardan.
let vivas: SpeechSynthesisUtterance[] = [];
function limpiar(s: SpeechSynthesis) {
  if (s.speaking || s.pending) s.cancel();
  vivas = [];
}

export function hayVoz(): boolean {
  return esWeb ? sintetizador() !== null || piper.hayPiper() : true;
}

// Lectura en frases cortas (unos 10 a 15 segundos cada una): así se puede retroceder,
// adelantar o saltar a un párrafo sin perder el hilo.
// alTerminar: se llama solo cuando la lectura llega al final sola (no al detenerla).
// empezar(lista, desde) lee otra lista de párrafos desde un párrafo (la usa el lector de libros).
type Frase = { texto: string; i: number };

export function useVoz(parrafos: string[], vozId = '', velocidad = VELOCIDAD_BASE, alTerminar?: () => void) {
  const terminar = useRef(alTerminar);
  terminar.current = alTerminar;
  const [estado, setEstado] = useState<EstadoVoz>('quieto');
  const [actual, setActual] = useState(-1);
  const [progreso, setProgreso] = useState(0); // descarga de la voz natural, 0 a 1
  const [aviso, setAviso] = useState('');
  const sesion = useRef(0); // para ignorar eventos de una lectura anterior
  const vozNativa = useRef<string | undefined>(undefined);
  const frases = useRef<Frase[]>([]);
  const pos = useRef(0); // frase que suena

  useEffect(() => {
    if (esWeb) return;
    Speech.getAvailableVoicesAsync()
      .then((vs) => {
        vozNativa.current = elegir(vs, (v) => v.language, (v) => v.quality === Speech.VoiceQuality.Enhanced)?.identifier;
      })
      .catch(() => {});
  }, []);

  const callar = () => {
    piper.cortar();
    const s = sintetizador();
    if (s) limpiar(s);
    else if (!esWeb) Speech.stop();
  };

  const detener = useCallback(() => {
    sesion.current++;
    callar();
    setEstado('quieto');
    setActual(-1);
  }, []);

  // Al salir de la nota se corta la lectura
  useEffect(() => detener, [detener]);

  const fin = (id: number) => {
    if (sesion.current !== id) return;
    setEstado('quieto');
    setActual(-1);
    terminar.current?.();
  };

  // Lee desde la frase "desde" hasta el final
  const arrancar = useCallback(
    (desde: number) => {
      const id = ++sesion.current;
      const lista = frases.current;
      if (!lista.length) return;
      const k0 = Math.max(0, Math.min(lista.length - 1, desde));
      pos.current = k0;
      setAviso('');
      callar();

      // Voz natural (Piper): se genera frase por frase y se prepara la siguiente mientras suena
      if (piper.esPiper(vozId) && piper.hayPiper()) {
        piper.destrabar(); // dentro del toque
        setEstado((e) => (e === 'quieto' || e === 'cargando' ? 'cargando' : 'hablando'));
        setProgreso(0);
        (async () => {
          try {
            const m = await piper.cargarMotor();
            await m.preparar(piper.idPiper(vozId), (p) => sesion.current === id && setProgreso(p));
            if (sesion.current !== id) return;
            let siguiente = m.sintetizar(lista[k0].texto);
            for (let k = k0; k < lista.length; k++) {
              const audio = await siguiente;
              if (sesion.current !== id) return;
              if (k + 1 < lista.length) siguiente = m.sintetizar(lista[k + 1].texto);
              pos.current = k;
              setActual(lista[k].i);
              setEstado((e) => (e === 'pausa' ? e : 'hablando'));
              await piper.sonar(audio, velocidad);
              if (sesion.current !== id) return;
            }
            fin(id);
          } catch (e) {
            if (sesion.current !== id) return;
            setEstado('quieto');
            setActual(-1);
            setAviso(`${piper.motivo(e)}. Probá de nuevo o elegí otra voz en Ajustes.`);
          }
        })();
        return;
      }

      setEstado('hablando');
      const s = sintetizador();
      if (s) {
        // En el iPhone hay que encolar todo dentro del mismo toque
        const voz = vozWeb(vozId);
        for (let k = k0; k < lista.length; k++) {
          const u = new SpeechSynthesisUtterance(lista[k].texto);
          vivas.push(u);
          u.lang = voz?.lang ?? 'es-MX';
          if (voz) u.voice = voz;
          u.rate = velocidad;
          u.onstart = () => {
            if (sesion.current !== id) return;
            pos.current = k;
            setActual(lista[k].i);
          };
          if (k === lista.length - 1) u.onend = () => fin(id);
          s.speak(u);
        }
        return;
      }

      // Celular con Expo Go: una frase detrás de la otra
      const decir = (k: number) => {
        if (sesion.current !== id) return;
        if (k >= lista.length) return fin(id);
        pos.current = k;
        setActual(lista[k].i);
        Speech.speak(lista[k].texto, {
          language: 'es-AR',
          voice: vozId || vozNativa.current,
          rate: velocidad,
          onDone: () => decir(k + 1),
          onError: () => detener(),
        });
      };
      decir(k0);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [detener, vozId, velocidad],
  );

  const empezar = useCallback(
    (propia?: string[], desdeParrafo = 0) => {
      const lista = (Array.isArray(propia) ? propia : parrafos).filter((p) => p.trim());
      frases.current = lista.flatMap((p, i) => piper.enFrases(p).map((texto) => ({ texto, i })));
      const k = frases.current.findIndex((f) => f.i >= desdeParrafo);
      arrancar(k < 0 ? 0 : k);
    },
    [parrafos, arrancar],
  );

  // Retrocede o adelanta frases (cada una dura unos 10 a 15 segundos)
  const saltar = useCallback(
    (paso: number) => {
      if (!frases.current.length) return;
      const k = pos.current + paso;
      if (k >= frases.current.length) {
        const id = ++sesion.current;
        callar();
        return fin(id);
      }
      arrancar(Math.max(0, k));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [arrancar],
  );

  // Lee desde un párrafo de la lista que ya está sonando
  const irAParrafo = useCallback(
    (i: number) => {
      const k = frases.current.findIndex((f) => f.i >= i);
      if (k >= 0) arrancar(k);
    },
    [arrancar],
  );

  const alternar = useCallback(() => {
    const s = sintetizador();
    if (estado === 'quieto') return empezar();
    if (estado === 'cargando') return detener();
    if (piper.esPiper(vozId) && piper.hayPiper()) {
      if (estado === 'hablando') {
        piper.pausar();
        setEstado('pausa');
      } else {
        piper.seguir();
        setEstado('hablando');
      }
      return;
    }
    if (estado === 'hablando') {
      if (s) s.pause();
      else Speech.pause().catch(() => detener());
      setEstado('pausa');
      return;
    }
    if (s) s.resume();
    else Speech.resume().catch(() => detener());
    setEstado('hablando');
  }, [estado, empezar, detener, vozId]);

  return { estado, actual, progreso, aviso, alternar, detener, empezar, saltar, irAParrafo };
}
