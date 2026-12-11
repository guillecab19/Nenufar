// Biblioteca de libros ePub: todo queda en el teléfono (IndexedDB), nada se sube.
// Dos depósitos: "libros" con los datos livianos y "archivos" con el ePub entero,
// para que listar la biblioteca no cargue todos los libros en memoria.

// fueraDeGuardados: sigue resaltado en el libro pero no aparece en Guardados
export type Resaltado = { cfi: string; texto: string; creado: string; fueraDeGuardados?: boolean };
export type Marcador = { cfi: string; texto: string; capitulo: string; porcentaje: number; creado: string };

export type Libro = {
  id: string;
  titulo: string;
  autor: string;
  portada: Blob | null;
  cfi: string; // dónde quedó la lectura
  porcentaje: number; // 0 a 1
  capitulo: string;
  ubicaciones: string; // índice de posiciones de epub.js, para calcular el porcentaje
  resaltados: Resaltado[];
  marcadores?: Marcador[]; // agregado después: los libros viejos no lo tienen
  agregado: string;
  abierto: string;
};

const BASE = 'nenufar-libros';
const LIBROS = 'libros';
const ARCHIVOS = 'archivos';
const AUDIO = 'audio'; // audiolibros: tramos de audio y su índice de tiempos

export const hayBiblioteca = () => typeof window !== 'undefined' && typeof indexedDB !== 'undefined';

let conexion: Promise<IDBDatabase> | null = null;
function abrir(): Promise<IDBDatabase> {
  if (!conexion) {
    conexion = new Promise((resolver, fallar) => {
      const pedido = indexedDB.open(BASE, 2);
      pedido.onupgradeneeded = () => {
        const db = pedido.result;
        if (!db.objectStoreNames.contains(LIBROS)) db.createObjectStore(LIBROS, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(ARCHIVOS)) db.createObjectStore(ARCHIVOS);
        if (!db.objectStoreNames.contains(AUDIO)) db.createObjectStore(AUDIO);
      };
      pedido.onsuccess = () => resolver(pedido.result);
      pedido.onerror = () => {
        conexion = null;
        fallar(pedido.error);
      };
    });
  }
  return conexion;
}

function hecho<T>(pedido: IDBRequest<T>): Promise<T> {
  return new Promise((resolver, fallar) => {
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => fallar(pedido.error);
  });
}

export async function listarLibros(): Promise<Libro[]> {
  const db = await abrir();
  const todos = await hecho(db.transaction(LIBROS).objectStore(LIBROS).getAll() as IDBRequest<Libro[]>);
  return todos.sort((a, b) => (b.abierto || b.agregado).localeCompare(a.abierto || a.agregado));
}

export async function archivoDe(id: string): Promise<ArrayBuffer | null> {
  const db = await abrir();
  return ((await hecho(db.transaction(ARCHIVOS).objectStore(ARCHIVOS).get(id))) as ArrayBuffer) ?? null;
}

export async function guardarLibro(libro: Libro, archivo?: ArrayBuffer) {
  const db = await abrir();
  const tx = db.transaction(archivo ? [LIBROS, ARCHIVOS] : [LIBROS], 'readwrite');
  tx.objectStore(LIBROS).put(libro);
  if (archivo) tx.objectStore(ARCHIVOS).put(archivo, libro.id);
  await new Promise<void>((resolver, fallar) => {
    tx.oncomplete = () => resolver();
    tx.onerror = () => fallar(tx.error);
    tx.onabort = () => fallar(tx.error ?? new Error('No se pudo guardar el libro'));
  });
}

export async function actualizarLibro(id: string, cambio: Partial<Libro>) {
  const db = await abrir();
  const actual = (await hecho(db.transaction(LIBROS).objectStore(LIBROS).get(id))) as Libro | undefined;
  if (!actual) return;
  await guardarLibro({ ...actual, ...cambio });
}

export async function borrarLibro(id: string) {
  const db = await abrir();
  const tx = db.transaction([LIBROS, ARCHIVOS, AUDIO], 'readwrite');
  tx.objectStore(LIBROS).delete(id);
  tx.objectStore(ARCHIVOS).delete(id);
  tx.objectStore(AUDIO).delete(IDBKeyRange.bound(`${id}|`, `${id}|\uffff`)); // su audiolibro también
  await new Promise<void>((resolver, fallar) => {
    tx.oncomplete = () => resolver();
    tx.onerror = () => fallar(tx.error);
  });
}

// Pide al navegador que no borre estos datos si el teléfono se queda sin espacio
export function pedirPersistencia() {
  try {
    navigator.storage?.persist?.();
  } catch {
    // no todos los navegadores lo permiten
  }
}

// Elige un archivo .epub con el selector del teléfono (Archivos en el iPhone)
export function elegirArchivo(): Promise<File | null> {
  return new Promise((resolver) => {
    const entrada = document.createElement('input');
    entrada.type = 'file';
    entrada.accept = '.epub,application/epub+zip';
    entrada.style.display = 'none';
    entrada.onchange = () => {
      resolver(entrada.files?.[0] ?? null);
      entrada.remove();
    };
    document.body.appendChild(entrada);
    entrada.click();
  });
}

// ——— Audio de los audiolibros ———
// Claves: "libro|voz|capítulo" para el índice y "libro|voz|capítulo|tramo" para el audio.

export async function audioLeer<T>(clave: string): Promise<T | null> {
  const db = await abrir();
  return ((await hecho(db.transaction(AUDIO).objectStore(AUDIO).get(clave))) as T) ?? null;
}

export async function audioGuardar(clave: string, valor: unknown) {
  const db = await abrir();
  await hecho(db.transaction(AUDIO, 'readwrite').objectStore(AUDIO).put(valor, clave));
}

// Borra todo lo que empieza con un prefijo (un capítulo, o un libro entero)
export async function audioBorrar(prefijo: string, exacta = false) {
  const db = await abrir();
  await hecho(db.transaction(AUDIO, 'readwrite').objectStore(AUDIO).delete(exacta ? prefijo : IDBKeyRange.bound(prefijo, prefijo + '\uffff')));
}
