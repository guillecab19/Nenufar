import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

// Lectura en voz alta con la voz que ya trae el teléfono (gratis, sin servicios externos).
// Prefiere español de Argentina; si el teléfono no la tiene, usa la más cercana.
const PREFERENCIA = ['es-AR', 'es-419', 'es-US', 'es-MX', 'es-CO', 'es-CL', 'es-ES'];
const VELOCIDAD = 0.98;

export type EstadoVoz = 'quieto' | 'hablando' | 'pausa';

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

export function hayVoz(): boolean {
  return esWeb ? sintetizador() !== null : true;
}

export function useVoz(parrafos: string[]) {
  const [estado, setEstado] = useState<EstadoVoz>('quieto');
  const [actual, setActual] = useState(-1);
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
    const s = sintetizador();
    if (s) s.cancel();
    else if (!esWeb) Speech.stop();
    setEstado('quieto');
    setActual(-1);
  }, []);

  // Al salir de la nota se corta la lectura
  useEffect(() => detener, [detener]);

  const empezar = useCallback(() => {
    const id = ++sesion.current;
    const lista = parrafos.filter((p) => p.trim());
    if (!lista.length) return;
    setEstado('hablando');

    const s = sintetizador();
    if (s) {
      // En el iPhone hay que encolar todo dentro del mismo toque
      s.cancel();
      const voz = elegir(vocesWeb, (v) => v.lang, (v) => v.localService);
      lista.forEach((texto, i) => {
        const u = new SpeechSynthesisUtterance(texto);
        u.lang = voz?.lang ?? 'es-AR';
        if (voz) u.voice = voz;
        u.rate = VELOCIDAD;
        u.onstart = () => sesion.current === id && setActual(i);
        u.onend = () => {
          if (sesion.current === id && i === lista.length - 1) {
            setEstado('quieto');
            setActual(-1);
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
        return;
      }
      setActual(i);
      Speech.speak(lista[i], {
        language: 'es-AR',
        voice: vozNativa.current,
        rate: VELOCIDAD,
        onDone: () => decir(i + 1),
        onError: () => detener(),
      });
    };
    decir(0);
  }, [parrafos, detener]);

  const alternar = useCallback(() => {
    const s = sintetizador();
    if (estado === 'quieto') return empezar();
    if (estado === 'hablando') {
      if (s) s.pause();
      else Speech.pause().catch(() => detener());
      setEstado('pausa');
      return;
    }
    if (s) s.resume();
    else Speech.resume().catch(() => detener());
    setEstado('hablando');
  }, [estado, empezar, detener]);

  return { estado, actual, alternar, detener };
}
