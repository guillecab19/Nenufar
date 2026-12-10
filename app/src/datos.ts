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

export const muestra: Edicion = require('../assets/muestra.json');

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

export async function edicionGuardada(): Promise<Edicion | null> {
  const s = await AsyncStorage.getItem(CLAVE_EDICION);
  return s ? (JSON.parse(s) as Edicion) : null;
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
  const ed = (await r.json()) as Edicion;
  await AsyncStorage.setItem(CLAVE_EDICION, JSON.stringify(ed));
  return ed;
}

// Guardados: se guarda la nota entera para poder leerla aunque salga de la edición
export async function leerGuardados(): Promise<Nota[]> {
  const s = await AsyncStorage.getItem(CLAVE_GUARDADOS);
  return s ? (JSON.parse(s) as Nota[]) : [];
}

export async function escribirGuardados(n: Nota[]) {
  await AsyncStorage.setItem(CLAVE_GUARDADOS, JSON.stringify(n));
}

// voz: identificador de la voz elegida para escuchar ('' = automática)
// letra: tamaño de la letra de lectura, de 0 (normal) a 2 (la más grande)
export type Prefs = { vista: 'tarjetas' | 'lista'; letra: number; leidas: string[]; voz: string; velocidad: number };
export const prefsBase: Prefs = { vista: 'tarjetas', letra: 0, leidas: [], voz: '', velocidad: 1 };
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
