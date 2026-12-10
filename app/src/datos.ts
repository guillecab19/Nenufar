import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export type Nota = {
  id: string;
  tema: string;
  fuente: string;
  url: string;
  idioma_original: string;
  titulo: string;
  resumen: string[];
  texto: string[];
  imagen: string;
  publicada: string;
  minutos: number;
  etiquetas: string[];
  grupo: { fuente: string; url: string; publicada?: string }[];
  breve?: boolean; // el texto es una versión breve de una nota más larga
  consulta?: string; // búsqueda sugerida para "Saber más"
};

export type Edicion = { generado: string; notas: Nota[] };

// El repo es privado: la app lee data/hoy.json con un token de solo lectura
// que se guarda en el celular (nunca en el repo).
export const REPO = 'guillecab19/nenufar';
const RUTA = 'data/hoy.json';

const CLAVE_TOKEN = 'nenufar.token';
const CLAVE_EDICION = 'nenufar.edicion';
const CLAVE_GUARDADOS = 'nenufar.guardados';
const CLAVE_PREFS = 'nenufar.prefs';


// SecureStore no existe en web; ahí alcanza con AsyncStorage (solo para probar)
export async function leerToken(): Promise<string> {
  if (Platform.OS === 'web') return (await AsyncStorage.getItem(CLAVE_TOKEN)) ?? '';
  return (await SecureStore.getItemAsync(CLAVE_TOKEN)) ?? '';
}

export async function guardarToken(t: string) {
  const v = t.trim();
  if (Platform.OS === 'web') {
    v ? await AsyncStorage.setItem(CLAVE_TOKEN, v) : await AsyncStorage.removeItem(CLAVE_TOKEN);
    return;
  }
  v ? await SecureStore.setItemAsync(CLAVE_TOKEN, v) : await SecureStore.deleteItemAsync(CLAVE_TOKEN);
}

// La edición la escribe otra sesión de Claude: si a una nota le falta un campo
// (pasó con "grupo"), se completa acá para que la app nunca se rompa al abrirla.
const lista = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()) : typeof v === 'string' && v.trim() ? [v] : []);
export function normalizarNota(n: Partial<Nota> & Record<string, unknown>): Nota | null {
  if (!n || typeof n.titulo !== 'string' || typeof n.url !== 'string') return null;
  return {
    id: String(n.id ?? n.url),
    tema: typeof n.tema === 'string' ? n.tema : 'tec',
    fuente: typeof n.fuente === 'string' ? n.fuente : '',
    url: n.url,
    idioma_original: typeof n.idioma_original === 'string' ? n.idioma_original : 'es',
    titulo: n.titulo,
    resumen: lista(n.resumen),
    texto: lista(n.texto),
    imagen: typeof n.imagen === 'string' ? n.imagen : '',
    publicada: typeof n.publicada === 'string' ? n.publicada : new Date().toISOString(),
    minutos: Math.max(1, Number(n.minutos) || 1),
    etiquetas: lista(n.etiquetas),
    grupo: Array.isArray(n.grupo) ? n.grupo.filter((g) => g && typeof g.url === 'string') : [],
    breve: n.breve === true,
    consulta: typeof n.consulta === 'string' ? n.consulta : '',
  };
}
export function normalizarEdicion(e: unknown): Edicion {
  const ed = (e ?? {}) as { generado?: unknown; notas?: unknown };
  const notas = (Array.isArray(ed.notas) ? ed.notas : []).map(normalizarNota).filter((n): n is Nota => n !== null);
  return { generado: typeof ed.generado === 'string' ? ed.generado : new Date().toISOString(), notas };
}

export const muestra: Edicion = normalizarEdicion(require('../assets/muestra.json'));

export async function edicionGuardada(): Promise<Edicion | null> {
  const s = await AsyncStorage.getItem(CLAVE_EDICION);
  if (!s) return null;
  try {
    return normalizarEdicion(JSON.parse(s));
  } catch {
    return null;
  }
}

export class ErrorEdicion extends Error {}

// Trae la última edición desde GitHub. Siempre pide la versión nueva (sin caché).
export async function traerEdicion(token: string): Promise<Edicion> {
  if (!token) throw new ErrorEdicion('Falta el token de GitHub. Cargalo en Ajustes.');
  let r: Response;
  try {
    r = await fetch(`https://api.github.com/repos/${REPO}/contents/${RUTA}?ref=main&t=${Date.now()}`, {
      headers: {
        Accept: 'application/vnd.github.raw+json',
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    throw new ErrorEdicion('Sin conexión. Te muestro la última edición guardada.');
  }
  if (r.status === 401) throw new ErrorEdicion('GitHub no aceptó el token. Revisalo en Ajustes.');
  if (r.status === 404) throw new ErrorEdicion('El token no tiene acceso al repo nenufar.');
  if (!r.ok) throw new ErrorEdicion(`GitHub respondió ${r.status}. Probá de nuevo en un rato.`);
  let ed: Edicion;
  try {
    ed = normalizarEdicion(await r.json());
  } catch {
    throw new ErrorEdicion('La edición llegó dañada. Probá de nuevo en un rato.');
  }
  await AsyncStorage.setItem(CLAVE_EDICION, JSON.stringify(ed));
  return ed;
}

// Guardados: se guarda la nota entera para poder leerla aunque salga de la edición
export async function leerGuardados(): Promise<Nota[]> {
  const s = await AsyncStorage.getItem(CLAVE_GUARDADOS);
  if (!s) return [];
  try {
    return (JSON.parse(s) as Nota[]).map((n) => normalizarNota(n as Partial<Nota> & Record<string, unknown>)).filter((n): n is Nota => n !== null);
  } catch {
    return [];
  }
}

export async function escribirGuardados(n: Nota[]) {
  await AsyncStorage.setItem(CLAVE_GUARDADOS, JSON.stringify(n));
}

// voz: identificador de la voz elegida para escuchar ('' = automática)
// letra: tamaño de la letra de lectura, de 0 (normal) a 2 (la más grande)
export type Prefs = { vista: 'tarjetas' | 'lista'; letra: number; leidas: string[]; voz: string; velocidad: number; modoLibro: 'paginas' | 'scroll' };
export const prefsBase: Prefs = { vista: 'tarjetas', letra: 0, leidas: [], voz: '', velocidad: 1, modoLibro: 'paginas' };
export const TAM_LETRA = [19, 22, 25];

export async function leerPrefs(): Promise<Prefs> {
  const s = await AsyncStorage.getItem(CLAVE_PREFS);
  if (!s) return prefsBase;
  const guardadas = JSON.parse(s) as Partial<Prefs> & { letraGrande?: boolean };
  const p = { ...prefsBase, ...guardadas };
  // Antes había solo "letra grande" sí o no
  if (guardadas.letra === undefined && guardadas.letraGrande) p.letra = 1;
  delete (p as { letraGrande?: boolean }).letraGrande;
  return p;
}

// Notas del día: publicadas hasta 24 horas antes de que se armara la edición
export function esDelDia(n: Nota, generado: string): boolean {
  const ref = new Date(generado).getTime() || Date.now();
  return ref - new Date(n.publicada).getTime() <= 24 * 3600 * 1000;
}

export async function escribirPrefs(p: Prefs) {
  await AsyncStorage.setItem(CLAVE_PREFS, JSON.stringify(p));
}

// Utilidades de texto
export function hace(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return `hace ${min || 1} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

export function proximaEdicion(): string {
  const h = new Date().getHours();
  return h >= 5 && h < 17 ? 'a las 17:00' : 'a las 5:00';
}

export function fechaLarga(d = new Date()): string {
  return d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
}
