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

// alTerminar: se llama solo cuando la lectura llega al final sola (no al detenerla).
// empezar(lista) permite leer otra lista de párrafos (la usa el lector de libros).
export function useVoz(parrafos: string[], vozId = '', velocidad = VELOCIDAD_BASE, alTerminar?: () => void) {
  const terminar = useRef(alTerminar);
  terminar.current = alTerminar;
  const [estado, setEstado] = useState<EstadoVoz>('quieto');
  const [actual, setActual] = useState(-1);
  const [progreso, setProgreso] = useState(0); // descarga de la voz natural, 0 a 1
  const [aviso, setAviso] = useState('');
  const sesion = useRef(0); // para ignorar eventos de una lectura anterior
  const vozNativa = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (esWeb) return;
    Speech.getAvailableVoicesAsync()
      .then((vs) => {
        vozNativa.current = elegir(vs, (v) => v.language, (v) => v.quality === Speech.VoiceQuality.Enhanced)?.identifier;
      })
      .catch(() => {});
  }, []);

  const detener = useCallback(() => {
    sesion.current++;
    piper.cortar();
    const s = sintetizador();
    if (s) limpiar(s);
    else if (!esWeb) Speech.stop();
    setEstado('quieto');
    setActual(-1);
  }, []);

  // Al salir de la nota se corta la lectura
  useEffect(() => detener, [detener]);

  const empezar = useCallback((propia?: string[]) => {
    const id = ++sesion.current;
    const lista = (Array.isArray(propia) ? propia : parrafos).filter((p) => p.trim());
    if (!lista.length) return;
    setAviso('');

    // Voz natural (Piper): se genera frase por frase y se prepara la siguiente mientras suena
    if (piper.esPiper(vozId) && piper.hayPiper()) {
      piper.destrabar(); // dentro del toque
      setEstado('cargando');
      setProgreso(0);
      const frases = lista.flatMap((p, i) => piper.enFrases(p).map((texto) => ({ texto, i })));
      (async () => {
        try {
          const m = await piper.cargarMotor();
          await m.preparar(piper.idPiper(vozId), (p) => sesion.current === id && setProgreso(p));
          if (sesion.current !== id) return;
          let siguiente = m.sintetizar(frases[0].texto);
          for (let k = 0; k < frases.length; k++) {
            const audio = await siguiente;
            if (sesion.current !== id) return;
            if (k + 1 < frases.length) siguiente = m.sintetizar(frases[k + 1].texto);
            setActual(frases[k].i);
            setEstado((e) => (e === 'cargando' ? 'hablando' : e));
            await piper.sonar(audio, velocidad);
            if (sesion.current !== id) return;
          }
          setEstado('quieto');
          setActual(-1);
          terminar.current?.();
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
      limpiar(s);
      const voz = vozWeb(vozId);
      lista.forEach((texto, i) => {
        const u = new SpeechSynthesisUtterance(texto);
        vivas.push(u);
        u.lang = voz?.lang ?? 'es-MX';
        if (voz) u.voice = voz;
        u.rate = velocidad;
        u.onstart = () => sesion.current === id && setActual(i);
        u.onend = () => {
          if (sesion.current === id && i === lista.length - 1) {
            setEstado('quieto');
            setActual(-1);
            terminar.current?.();
          }
        };
        s.speak(u);
      });
      return;
    }

    // Celular con Expo Go: un párrafo detrás del otro
    const decir = (i: number) => {
      if (sesion.current !== id) return;
      if (i >= lista.length) {
        setEstado('quieto');
        setActual(-1);
        terminar.current?.();
        return;
      }
      setActual(i);
      Speech.speak(lista[i], {
        language: 'es-AR',
        voice: vozId || vozNativa.current,
        rate: velocidad,
        onDone: () => decir(i + 1),
        onError: () => detener(),
      });
    };
    decir(0);
  }, [parrafos, detener, vozId, velocidad]);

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

  return { estado, actual, progreso, aviso, alternar, detener, empezar };
}
