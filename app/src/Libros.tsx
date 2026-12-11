import { BlurView } from 'expo-blur';
import ePub, { EpubCFI } from 'epubjs';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, FlatList, Linking, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { actualizarLibro, archivoDe, borrarLibro, elegirArchivo, guardarLibro, hayBiblioteca, Libro, listarLibros, Marcador, pedirPersistencia, Resaltado } from './biblioteca';
import { TAM_LETRA } from './datos';
import { Boton, Icono, vibrar, Vidrio } from './piezas';
import { color, fuente } from './tema';
import { Audiolibro, hayAudiolibro, hojasDe, Info } from './audiolibro';
import { hayVoz, useVoz } from './voz';

export type ModoLibro = 'paginas' | 'scroll';
const web = Platform.OS === 'web';
const ANCHO = Math.min(Dimensions.get('window').width, 520);
// Tamaño de letra del libro para cada paso del botón Aa
const ESCALA = ['119%', '138%', '156%']; // ≈ 19, 22 y 25 px, como en las notas
const BLOQUES = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, dd, dt, figcaption, pre';
const compararCfi = (() => {
  const c = new EpubCFI();
  return (a: string, b: string) => {
    try {
      return c.compare(a, b);
    } catch {
      return 0;
    }
  };
})();
const limpio = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();

// Portada guardada como Blob → dirección que puede mostrar una imagen
function usePortada(blob: Blob | null): string | null {
  const url = useMemo(() => (blob && web ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  return url;
}

// ——— Biblioteca ———

export type Destino = { id: string; cfi: string };
type BibliotecaProps = { letra: number; modo: ModoLibro; vozId: string; velocidad: number; abrirEn?: Destino | null; onAbierto?: () => void; onLetra: () => void; onModo: (m: ModoLibro) => void };

export function Biblioteca({ letra, modo, vozId, velocidad, abrirEn, onAbierto, onLetra, onModo }: BibliotecaProps) {
  const ins = useSafeAreaInsets();
  const [libros, setLibros] = useState<Libro[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [abierto, setAbierto] = useState<Libro | null>(null);
  const [aBorrar, setABorrar] = useState<Libro | null>(null);

  const recargar = useCallback(() => {
    if (!hayBiblioteca()) return setLibros([]);
    listarLibros()
      .then(setLibros)
      .catch(() => setLibros([]));
  }, []);
  useEffect(recargar, [recargar]);

  // Abrir un libro justo en una frase (desde Guardados)
  useEffect(() => {
    if (!abrirEn || !libros) return;
    const l = libros.find((x) => x.id === abrirEn.id);
    if (l) setAbierto({ ...l, cfi: abrirEn.cfi });
    onAbierto?.();
  }, [abrirEn, libros, onAbierto]);

  // Borrar con "Deshacer": el libro desaparece enseguida y se borra de verdad a los 5 segundos
  useEffect(() => {
    if (!aBorrar) return;
    const t = setTimeout(() => {
      borrarLibro(aBorrar.id).finally(() => {
        setABorrar(null);
        recargar();
      });
    }, 5000);
    return () => clearTimeout(t);
  }, [aBorrar, recargar]);

  const agregar = async () => {
    setError('');
    const archivo = await elegirArchivo();
    if (!archivo) return;
    setCargando(true);
    try {
      const datos = await archivo.arrayBuffer();
      const libro = await leerDatos(datos, archivo.name);
      await guardarLibro(libro, datos);
      pedirPersistencia();
      recargar();
      setAbierto(libro);
    } catch (e) {
      setError(e instanceof Error && e.message.startsWith('Ese archivo') ? e.message : 'No pude abrir ese archivo. Tiene que ser un .epub sin protección (DRM).');
    } finally {
      setCargando(false);
    }
  };

  if (!web) {
    return (
      <View style={[st.vacio, { paddingTop: ins.top + 40 }]}>
        <Text style={st.h1}>Libros</Text>
        <Text style={st.sub}>Por ahora los libros funcionan en la versión web de Nenúfar.</Text>
      </View>
    );
  }

  const visibles = (libros ?? []).filter((l) => l.id !== aBorrar?.id);
  const ultimo = visibles.find((l) => l.abierto);
  const resto = visibles;

  const cabecera = (
    <View>
      <View style={[st.hola, { paddingTop: ins.top + 24 }]}>
        <Text style={st.mono}>LIBROS</Text>
        <Text style={st.h1}>Tu biblioteca</Text>
        <Text style={st.sub}>Los libros quedan guardados en este teléfono. No se suben a ningún lado.</Text>
        <View style={{ flexDirection: 'row', marginTop: 14 }}>
          {cargando ? <ActivityIndicator color={color.blush} /> : <Boton claro texto="Agregar libro" onPress={agregar} />}
        </View>
        {error ? <Text style={[st.sub, { color: color.blush }]}>{error}</Text> : null}
      </View>
      {ultimo && (
        <Pressable onPress={() => setAbierto(ultimo)} style={{ marginHorizontal: 20, marginBottom: 22 }} accessibilityLabel={`Seguir leyendo ${ultimo.titulo}`}>
          <SeguirLeyendo libro={ultimo} />
        </Pressable>
      )}
      {resto.length > 0 && (
        <View style={st.sec}>
          <Text style={st.h3}>Todos</Text>
          <Text style={st.mono}>{resto.length} {resto.length === 1 ? 'libro' : 'libros'}</Text>
        </View>
      )}
    </View>
  );

  return (
    <>
      <FlatList
        data={libros === null ? [] : resto}
        keyExtractor={(l) => l.id}
        numColumns={2}
        ListHeaderComponent={cabecera}
        columnWrapperStyle={{ gap: 14, paddingHorizontal: 20 }}
        ItemSeparatorComponent={() => <View style={{ height: 18 }} />}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => setAbierto(item)}
            onLongPress={() => {
              vibrar();
              setABorrar(item);
            }}
            style={{ width: (ANCHO - 54) / 2 }}
            accessibilityLabel={`${item.titulo}, ${Math.round(item.porcentaje * 100)}% leído. Mantené apretado para borrarlo.`}
          >
            <Tapa libro={item} />
            <Text style={st.tituloLibro} numberOfLines={2}>{item.titulo}</Text>
            <Text style={st.meta} numberOfLines={1}>{item.autor || 'Autor desconocido'}</Text>
          </Pressable>
        )}
        ListEmptyComponent={
          libros === null ? undefined : (
            <Vidrio style={{ marginHorizontal: 20 }} radio={24}>
              <View style={{ padding: 22, gap: 8 }}>
                <Text style={st.h3}>Todavía no hay libros</Text>
                <Text style={st.sub}>
                  Tocá “Agregar libro” y elegí un archivo .epub desde Archivos. Funcionan los libros sin protección (DRM): por ejemplo los de Standard Ebooks o Project Gutenberg, o los que convertís con Calibre. Los comprados en Kindle o Apple Books vienen bloqueados y no se pueden abrir.
                </Text>
              </View>
            </Vidrio>
          )
        }
        contentContainerStyle={{ paddingBottom: ins.bottom + 120 }}
        showsVerticalScrollIndicator={false}
      />

      {aBorrar && (
        <View style={[st.toast, { bottom: Math.max(14, ins.bottom) + 78 }]}>
          <Vidrio radio={999} intensidad={40}>
            <View style={st.toastIn}>
              <Text style={[st.cuerpo, { flex: 1 }]} numberOfLines={1}>Borraste “{aBorrar.titulo}”</Text>
              <Pressable onPress={() => setABorrar(null)} hitSlop={10} accessibilityLabel="Deshacer">
                <Text style={st.accion}>Deshacer</Text>
              </Pressable>
            </View>
          </Vidrio>
        </View>
      )}

      {abierto && (
        <LectorLibro
          libro={abierto}
          letra={letra}
          modo={modo}
          vozId={vozId}
          velocidad={velocidad}
          onLetra={onLetra}
          onModo={onModo}
          onCerrar={() => {
            setAbierto(null);
            recargar();
          }}
        />
      )}
    </>
  );
}

// Lee título, autor y portada de un ePub nuevo
async function leerDatos(datos: ArrayBuffer, nombre: string): Promise<Libro> {
  const libro = ePub(datos);
  try {
    await libro.ready;
    const meta = await libro.loaded.metadata;
    let portada: Blob | null = null;
    try {
      const url = await libro.coverUrl();
      if (url) portada = await (await fetch(url)).blob();
    } catch {
      portada = null;
    }
    const ahora = new Date().toISOString();
    return {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      titulo: meta.title?.trim() || nombre.replace(/\.epub$/i, ''),
      autor: meta.creator?.trim() || '',
      portada,
      cfi: '',
      porcentaje: 0,
      capitulo: '',
      ubicaciones: '',
      resaltados: [],
      agregado: ahora,
      abierto: '',
    };
  } catch {
    throw new Error('Ese archivo no es un ePub que pueda leer. Tiene que ser un .epub sin protección (DRM).');
  } finally {
    libro.destroy();
  }
}

function Tapa({ libro, alto }: { libro: Libro; alto?: number }) {
  const url = usePortada(libro.portada);
  const ancho = (ANCHO - 54) / 2;
  return (
    <View style={[st.tapa, { width: alto ? (alto * 2) / 3 : ancho, height: alto ?? ancho * 1.5 }]}>
      {url ? (
        <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      ) : (
        <View style={st.tapaVacia}>
          <Text style={st.tapaTitulo} numberOfLines={5}>{libro.titulo}</Text>
        </View>
      )}
      <View style={st.barraProgreso}>
        <View style={[st.progreso, { width: `${Math.round(libro.porcentaje * 100)}%` }]} />
      </View>
    </View>
  );
}

function SeguirLeyendo({ libro }: { libro: Libro }) {
  const url = usePortada(libro.portada);
  return (
    <View style={st.seguir}>
      {url ? <img src={url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(28px) brightness(0.55)', transform: 'scale(1.3)' }} /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(14,14,13,0.35)' }]} />
      <View style={{ flexDirection: 'row', gap: 16, padding: 18, alignItems: 'center' }}>
        <Tapa libro={libro} alto={132} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={st.mono}>SEGUIR LEYENDO</Text>
          <Text style={[st.h3, { fontSize: 20 }]} numberOfLines={3}>{libro.titulo}</Text>
          {libro.capitulo ? <Text style={st.meta} numberOfLines={1}>{libro.capitulo}</Text> : null}
          <Text style={[st.mono, { color: color.blush }]}>{Math.round(libro.porcentaje * 100)}% LEÍDO</Text>
        </View>
      </View>
    </View>
  );
}

// ——— Frases de los libros, para Guardados ———

type Frase = Resaltado & { libroId: string; titulo: string; autor: string };

export function FrasesGuardadas({ onAbrir }: { onAbrir: (d: Destino) => void }) {
  const [frases, setFrases] = useState<Frase[]>([]);
  const cargar = useCallback(() => {
    if (!web || !hayBiblioteca()) return;
    listarLibros()
      .then((ls) =>
        setFrases(
          ls
            .flatMap((l) => l.resaltados.filter((r) => !r.fueraDeGuardados).map((r) => ({ ...r, libroId: l.id, titulo: l.titulo, autor: l.autor })))
            .sort((a, b) => b.creado.localeCompare(a.creado)),
        ),
      )
      .catch(() => {});
  }, []);
  useEffect(cargar, [cargar]);

  const sacar = async (f: Frase) => {
    vibrar();
    setFrases((fs) => fs.filter((x) => !(x.libroId === f.libroId && x.cfi === f.cfi)));
    const l = (await listarLibros()).find((x) => x.id === f.libroId);
    if (l) await actualizarLibro(l.id, { resaltados: l.resaltados.map((r) => (r.cfi === f.cfi ? { ...r, fueraDeGuardados: true } : r)) }).catch(() => {});
  };
  const cita = (f: Frase) => `“${f.texto}”\n— ${f.titulo}${f.autor ? `, ${f.autor}` : ''}`;
  const compartir = (f: Frase) => {
    Share.share({ message: cita(f) }).catch(() => {});
  };
  const preguntar = (f: Frase) => {
    const pedido = `Estoy leyendo «${f.titulo}»${f.autor ? ` de ${f.autor}` : ''}. Este pasaje: «${f.texto.slice(0, 900)}». Explicámelo con contexto, en español y sin spoilers de lo que viene.`;
    Linking.openURL(`https://claude.ai/new?q=${encodeURIComponent(pedido)}`);
  };

  if (!frases.length) return null;
  return (
    <View style={{ paddingHorizontal: 20, marginBottom: 22 }}>
      <View style={[st.sec, { paddingHorizontal: 0 }]}>
        <Text style={st.h3}>De tus libros</Text>
        <Text style={st.mono}>{frases.length} {frases.length === 1 ? 'FRASE' : 'FRASES'}</Text>
      </View>
      <View style={{ gap: 12 }}>
        {frases.map((f) => (
          <Vidrio key={`${f.libroId}-${f.cfi}`} radio={22}>
            <View style={{ padding: 18, gap: 10 }}>
              <Pressable onPress={() => onAbrir({ id: f.libroId, cfi: f.cfi })} accessibilityLabel={`Abrir ${f.titulo} en esta frase`}>
                <Text style={st.frase} numberOfLines={8}>“{f.texto}”</Text>
                <Text style={[st.mono, { marginTop: 10 }]} numberOfLines={1}>
                  {f.titulo.toUpperCase()}
                  {f.autor ? ` · ${f.autor.toUpperCase()}` : ''}
                </Text>
              </Pressable>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
                <Pressable onPress={() => onAbrir({ id: f.libroId, cfi: f.cfi })} hitSlop={8}><Text style={[st.mono, { color: color.blush }]}>ABRIR</Text></Pressable>
                <Pressable onPress={() => preguntar(f)} hitSlop={8} accessibilityLabel="Preguntarle a Claude sobre esta frase"><Text style={st.mono}>PREGUNTAR</Text></Pressable>
                <Pressable onPress={() => compartir(f)} hitSlop={8}><Text style={st.mono}>COMPARTIR</Text></Pressable>
                <Pressable onPress={() => sacar(f)} hitSlop={8} accessibilityLabel="Sacar de Guardados (sigue resaltada en el libro)"><Text style={st.mono}>SACAR DE ACÁ</Text></Pressable>
              </View>
            </View>
          </Vidrio>
        ))}
      </View>
    </View>
  );
}

// ——— Lector de libros ———

type Capitulo = { label: string; href: string; nivel: number };
type Seleccion = { cfi: string; texto: string } | null;

type LectorProps = { libro: Libro; letra: number; modo: ModoLibro; vozId: string; velocidad: number; onLetra: () => void; onModo: (m: ModoLibro) => void; onCerrar: () => void };

function LectorLibro({ libro, letra, modo, vozId, velocidad, onLetra, onModo, onCerrar }: LectorProps) {
  const ins = useSafeAreaInsets();
  const caja = useRef<React.ComponentRef<typeof View>>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const motor = useRef<{ libro: any; vista: any } | null>(null);
  const [listo, setListo] = useState(false);
  const [error, setError] = useState('');
  const [controles, setControles] = useState(true);
  const [indice, setIndice] = useState(false);
  const [capitulos, setCapitulos] = useState<Capitulo[]>([]);
  const [lugar, setLugar] = useState({ cfi: libro.cfi, fin: libro.cfi, porcentaje: libro.porcentaje, capitulo: libro.capitulo, pagina: 0, paginas: 0 });
  const [marcadores, setMarcadores] = useState<Marcador[]>(libro.marcadores ?? []);
  const [resaltados, setResaltados] = useState<Resaltado[]>(libro.resaltados);
  const [seleccion, setSeleccion] = useState<Seleccion>(null);
  const [tocado, setTocado] = useState<string | null>(null); // resaltado tocado, para poder quitarlo
  const lugarRef = useRef(lugar);
  lugarRef.current = lugar;
  const acciones = useRef({ onCerrar, setControles, setSeleccion, setTocado, tocarParrafo: (_el: HTMLElement): boolean => false, saltarCapitulo: (_p: number) => {}, aMano: () => {} });
  acciones.current = { onCerrar, setControles, setSeleccion, setTocado, tocarParrafo: (el) => tocarParrafo(el), saltarCapitulo: (p) => saltarCapitulo(p), aMano: () => (manual.current = Date.now()) };
  const resaltadosRef = useRef(resaltados);
  resaltadosRef.current = resaltados;
  const dy = useRef(new Animated.Value(0)).current;
  const modoRef = useRef(modo);
  modoRef.current = modo;
  const ubicaciones = useRef(libro.ubicaciones);

  // ——— Escuchar el libro ———
  // Se lee desde el primer párrafo de la página que se ve; al terminar el capítulo sigue con el próximo.
  const bloques = useRef<HTMLElement[]>([]);
  const leyendo = useRef(false); // true mientras se escucha el libro (para seguir de capítulo)
  const seguirRef = useRef<() => void>(() => {});
  const voz = useVoz([], vozId, velocidad, () => seguirRef.current());
  const vozRef = useRef(voz);
  vozRef.current = voz;

  const sacarResaltadoVoz = () => {
    bloques.current.forEach((b) => b.classList?.remove('nf-sonando'));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    motor.current?.vista?.getContents?.().forEach((c: any) => c.document?.querySelectorAll('.nf-sonando').forEach((e: Element) => e.classList.remove('nf-sonando')));
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const contenido = (): any => motor.current?.vista?.getContents?.()[0];
  const seccionVisible = (): number => motor.current?.vista?.location?.start?.index ?? -1;

  // Primer párrafo que se ve en la página actual
  const primeraHojaVisible = (hojas: HTMLElement[]): number => {
    const c = contenido();
    if (!c || !lugarRef.current.cfi) return 0;
    try {
      const nodo = c.range(lugarRef.current.cfi).startContainer as Node;
      return Math.max(0, hojas.findIndex((el) => el.contains(nodo) || !!(el.compareDocumentPosition(nodo) & Node.DOCUMENT_POSITION_PRECEDING)));
    } catch {
      return 0;
    }
  };

  // Párrafos del capítulo que se ve, desde la página actual (o desde el principio)
  const tomarParrafos = (desdeElPrincipio = false): string[] => {
    const c = contenido();
    if (!c) return [];
    const hojas = hojasDe(c.document);
    const desde = desdeElPrincipio ? 0 : primeraHojaVisible(hojas);
    sacarResaltadoVoz();
    bloques.current = hojas.slice(desde);
    return bloques.current.map((el) => limpio(el.textContent));
  };

  // ——— Audiolibro: con una voz natural, el audio se arma por adelantado y suena continuo ———
  const conAudiolibro = hayAudiolibro(vozId);
  const libroAudio = useRef<Audiolibro | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const infoRef = useRef<Info | null>(null);
  const mostrada = useRef<Info | null>(null);
  const manual = useRef(0); // cuándo moviste la página a mano: la voz no te arrastra por unos segundos
  const siguiendo = useRef(false);

  const audiolibro = (): Audiolibro | null => {
    const m = motor.current;
    if (!m) return null;
    if (!libroAudio.current) {
      const a = new Audiolibro(libro.id, vozId, m.libro, libro.titulo, libro.autor, {
        alCambiar: (i) => {
          infoRef.current = i;
          const v = mostrada.current;
          // La pantalla se actualiza solo si cambió algo que se ve
          if (
            !v || v.estado !== i.estado || v.bloque !== i.bloque || v.caracter !== i.caracter || v.seccion !== i.seccion || v.aviso !== i.aviso || v.progreso !== i.progreso ||
            Math.abs(v.tiempo - i.tiempo) >= 0.5 || Math.abs(v.duracion - i.duracion) >= 1 || Math.abs(v.listoHasta - i.listoHasta) >= 1 || v.estimada !== i.estimada
          ) {
            mostrada.current = i;
            setInfo(i);
          }
        },
        alCapitulo: (s) => void mostrarCapituloQueSuena(s),
      });
      a.setVelocidad(velocidad);
      libroAudio.current = a;
    }
    return libroAudio.current;
  };

  const escucharAudio = () => {
    const a = audiolibro();
    if (!a) return;
    const i = infoRef.current;
    if (i && i.estado !== 'quieto') return a.alternar();
    const c = contenido();
    const s = seccionVisible();
    if (!c || s < 0) return;
    manual.current = 0;
    a.capitulo = lugarRef.current.capitulo;
    void a.escucharDesdeBloque(s, primeraHojaVisible(hojasDe(c.document)));
  };

  // Terminó un capítulo y empezó el siguiente: el lector lo muestra (salvo que estés hojeando otra parte)
  const mostrarCapituloQueSuena = async (s: number) => {
    const m = motor.current;
    const sec = m?.libro.spine.get(s);
    if (!m || !sec || Date.now() - manual.current < 8000) return;
    await m.vista.display(sec.href);
    seguirVoz();
  };

  // Un rango de un carácter, en el punto del párrafo donde empieza la frase que suena
  const puntoEn = (el: HTMLElement, caracter: number): Range | null => {
    const doc = el.ownerDocument;
    const w = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let cuenta = 0;
    let primero = true;
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const crudo = n.textContent ?? '';
      let t = crudo.replace(/\s+/g, ' ');
      if (primero) t = t.replace(/^ /, '');
      if (t) primero = false;
      if (cuenta + t.length > caracter) {
        const r = doc.createRange();
        const o = Math.max(0, Math.min(crudo.length - 1, caracter - cuenta));
        r.setStart(n, o);
        r.setEnd(n, Math.min(crudo.length, o + 1));
        return r;
      }
      cuenta += t.length;
    }
    return null;
  };

  // Marca el párrafo que suena y, si la frase quedó fuera de la pantalla, la pagina la acompaña
  const seguirVoz = async () => {
    const i = infoRef.current;
    const c = contenido();
    sacarResaltadoVoz();
    if (!i || i.estado === 'quieto' || !c || seccionVisible() !== i.seccion) return;
    const el = hojasDe(c.document)[i.bloque];
    if (!el) return;
    el.classList.add('nf-sonando');
    if (libroAudio.current) libroAudio.current.capitulo = lugarRef.current.capitulo;
    if (siguiendo.current || Date.now() - manual.current < 8000) return;
    const r = puntoEn(el, i.caracter);
    const marco = el.ownerDocument.defaultView?.frameElement?.getBoundingClientRect();
    if (!r || !marco) return;
    siguiendo.current = true;
    try {
      if (modoRef.current === 'paginas') {
        const v = motor.current?.vista;
        const lado = () => {
          const x = (el.ownerDocument.defaultView?.frameElement?.getBoundingClientRect().left ?? 0) + r.getBoundingClientRect().left;
          return x < 0 ? -1 : x > window.innerWidth - 4 ? 1 : 0;
        };
        // Lejos (por ejemplo, después de adelantar): primero al principio del párrafo
        if (Math.abs(marco.left + r.getBoundingClientRect().left) > window.innerWidth * 3) await v?.display(c.cfiFromRange(r));
        for (let n = 0, d = lado(); d !== 0 && n < 8 && seccionVisible() === i.seccion; n++, d = lado()) await (d > 0 ? v?.next() : v?.prev());
      } else {
        const y = marco.top + r.getBoundingClientRect().top;
        if (y < 90 || y > window.innerHeight * 0.66) {
          let caja: HTMLElement | null = (el.ownerDocument.defaultView?.frameElement as HTMLElement | null)?.parentElement ?? null;
          while (caja && !(caja.scrollHeight > caja.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(caja).overflowY))) caja = caja.parentElement;
          if (caja) caja.scrollBy({ top: y - window.innerHeight * 0.3, behavior: 'smooth' });
          else el.scrollIntoView({ block: 'start', behavior: 'smooth' });
        }
      }
    } catch {
      // nada
    } finally {
      siguiendo.current = false;
    }
  };
  useEffect(() => {
    void seguirVoz();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info?.bloque, info?.caracter, info?.seccion, info?.estado === 'quieto', lugar.cfi]);
  useEffect(() => libroAudio.current?.setVelocidad(velocidad), [velocidad]);

  const escuchar = () => {
    if (conAudiolibro) return escucharAudio();
    if (voz.estado !== 'quieto') return voz.alternar();
    const lista = tomarParrafos();
    if (!lista.length) return;
    leyendo.current = true;
    voz.empezar(lista);
  };
  // Mientras suena, tocar un párrafo lee desde ahí. Devuelve true si lo usó.
  const tocarParrafo = (el: HTMLElement): boolean => {
    if (libroAudio.current) {
      const i = infoRef.current;
      if (!i || i.estado === 'quieto') return false;
      const bloque = el.closest?.(BLOQUES) as HTMLElement | null;
      if (!bloque) return false;
      const hojas = hojasDe(el.ownerDocument);
      let k = hojas.indexOf(bloque);
      if (k < 0) k = hojas.findIndex((h) => bloque.contains(h));
      if (k < 0) return false;
      vibrar();
      manual.current = 0;
      void libroAudio.current.escucharDesdeBloque(seccionVisible(), k);
      return true;
    }
    if (vozRef.current.estado === 'quieto') return false;
    const bloque = el.closest?.(BLOQUES) as HTMLElement | null;
    if (!bloque) return false;
    let i = bloques.current.indexOf(bloque);
    if (i < 0) {
      // Un párrafo anterior al punto donde empezó: se vuelven a tomar desde el principio del capítulo
      const lista = tomarParrafos(true);
      i = bloques.current.indexOf(bloque);
      if (i < 0) return false;
      vibrar();
      vozRef.current.empezar(lista, i);
      return true;
    }
    vibrar();
    vozRef.current.irAParrafo(i);
    return true;
  };
  const dejarDeEscuchar = useCallback(() => {
    leyendo.current = false;
    vozRef.current.detener();
    libroAudio.current?.detener();
    sacarResaltadoVoz();
  }, []);

  // Capítulo terminado: pasa al siguiente y sigue leyendo (salta capítulos vacíos, como la tapa)
  seguirRef.current = async () => {
    sacarResaltadoVoz();
    const m = motor.current;
    if (!leyendo.current || !m) return;
    let i = m.vista.location?.start?.index;
    for (let intentos = 0; intentos < 5 && typeof i === 'number'; intentos++) {
      const sec = m.libro.spine.get(++i);
      if (!sec) break;
      await m.vista.display(sec.href);
      if (!leyendo.current) return;
      const lista = tomarParrafos(true);
      if (lista.length) return vozRef.current.empezar(lista);
    }
    leyendo.current = false;
  };

  // El párrafo que suena se marca y la página lo acompaña
  useEffect(() => {
    const el = bloques.current[voz.actual];
    sacarResaltadoVoz();
    if (!el || voz.actual < 0) return;
    el.classList.add('nf-sonando');
    const c = motor.current?.vista?.getContents?.()[0];
    if (modoRef.current === 'paginas') {
      try {
        motor.current?.vista?.display(c.cfiFromNode(el));
      } catch {
        // nada
      }
    } else {
      const marco = el.ownerDocument.defaultView?.frameElement?.getBoundingClientRect();
      const arriba = (marco?.top ?? 0) + el.getBoundingClientRect().top;
      if (arriba < 90 || arriba > window.innerHeight * 0.62) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  }, [voz.actual]);

  // ——— Marcadores ———
  const marcadorAqui = marcadores.find((m) => compararCfi(m.cfi, lugar.cfi) >= 0 && compararCfi(m.cfi, lugar.fin) <= 0);
  const alternarMarcador = () => {
    vibrar();
    let nuevo: Marcador[];
    if (marcadorAqui) nuevo = marcadores.filter((m) => m !== marcadorAqui);
    else {
      let texto = '';
      try {
        const c = motor.current?.vista?.getContents?.()[0];
        const r: Range = c.range(lugar.cfi);
        texto = limpio((r.startContainer.textContent ?? '').slice(r.startOffset)).slice(0, 160);
      } catch {
        texto = '';
      }
      nuevo = [...marcadores, { cfi: lugar.cfi, texto, capitulo: lugar.capitulo, porcentaje: lugar.porcentaje, creado: new Date().toISOString() }].sort((a, b) => compararCfi(a.cfi, b.cfi));
    }
    setMarcadores(nuevo);
    actualizarLibro(libro.id, { marcadores: nuevo }).catch(() => {});
  };
  const quitarMarcador = (cfi: string) => {
    const nuevo = marcadores.filter((m) => m.cfi !== cfi);
    setMarcadores(nuevo);
    actualizarLibro(libro.id, { marcadores: nuevo }).catch(() => {});
  };

  // Guardado de la posición (cada tanto, y al cerrar)
  const guardar = useCallback(() => {
    const l = lugarRef.current;
    actualizarLibro(libro.id, { cfi: l.cfi, porcentaje: l.porcentaje, capitulo: l.capitulo, abierto: new Date().toISOString() }).catch(() => {});
  }, [libro.id]);

  const marcarResaltado = useCallback((cfi: string) => {
    motor.current?.vista?.annotations.highlight(cfi, {}, () => acciones.current.setTocado(cfi), 'nf-resaltado', {
      fill: color.blush,
      'fill-opacity': '0.32',
      'mix-blend-mode': 'screen',
    });
  }, []);

  // Arma el libro (y lo rearma al cambiar entre páginas y scroll)
  useEffect(() => {
    let vivo = true;
    const el = caja.current as unknown as HTMLElement | null;
    if (!el) return;
    (async () => {
      try {
        const datos = await archivoDe(libro.id);
        if (!datos) throw new Error('sin archivo');
        if (!vivo) return;
        const lb = ePub(datos);
        const vista = lb.renderTo(el, {
          width: '100%',
          height: '100%',
          flow: modo === 'scroll' ? 'scrolled-doc' : 'paginated',
          manager: 'default',
          spread: 'auto',
          minSpreadWidth: 760, // vertical: una página; horizontal: dos
          // Safari no entrega toques ni selección dentro del libro si el marco bloquea scripts:
          // se permiten, pero antes se borra todo código que traiga el ePub (ver abajo).
          allowScriptedContent: true,
        });
        // Va después de que epub.js abre el libro, para correr último sobre el contenido final
        await lb.opened;
        if (!vivo) return;
        lb.spine.hooks.serialize.register((_salida: string, seccion: { output: string }) => {
          seccion.output = (seccion.output ?? '')
            .replace(/<((?:\w+:)?(?:script|iframe|object|embed|frame|frameset|applet))\b[\s\S]*?<\/\1\s*>/gi, '')
            .replace(/<(?:\w+:)?(?:script|iframe|object|embed|frame|base|applet)\b[^>]*>/gi, '')
            .replace(/<meta[^>]+http-equiv[^>]*>/gi, '')
            .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
            .replace(/(href|src|xlink:href)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
        });
        motor.current = { libro: lb, vista };
        vista.themes.default({
          'html, body': { background: 'transparent !important', color: `${color.lectura} !important` },
          body: { 'font-family': "'Iowan Old Style', 'Palatino', 'Georgia', serif !important", 'line-height': '1.62 !important', 'text-align': 'left !important', '-webkit-hyphens': 'auto', hyphens: 'auto' },
          'p, li, div, span': { color: `${color.lectura} !important`, 'font-family': 'inherit !important' },
          'h1, h2, h3, h4': { color: `${color.tinta} !important`, 'font-family': "-apple-system, 'Inter', sans-serif !important", 'line-height': '1.25 !important' },
          a: { color: `${color.blush} !important` },
          img: { 'max-width': '100% !important', height: 'auto !important' },
          '::selection': { background: 'rgba(233,201,198,0.45)' },
          '.nf-siguiente': { display: 'block', margin: '48px auto 64px', padding: '14px 26px', 'border-radius': '999px', border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.06)', color: `${color.tinta} !important`, 'font-family': "-apple-system, 'Inter', sans-serif !important", 'font-size': '16px', 'text-align': 'center' },
          '.nf-sonando': { background: 'rgba(233,201,198,0.16) !important', 'box-shadow': '0 0 0 6px rgba(233,201,198,0.16)', 'border-radius': '4px' },
        });
        vista.themes.fontSize(ESCALA[letra] ?? ESCALA[0]);

        // Gestos y toques dentro de la página del libro
        vista.hooks.content.register((contenido: { document: Document; window: Window }) => {
          let x0 = 0, y0 = 0, t0 = 0, deslizo = false, moviendo = false;
          const doc = contenido.document;
          const hayTextoElegido = () => !!contenido.window.getSelection()?.toString();
          doc.addEventListener('touchstart', (e: TouchEvent) => {
            x0 = e.touches[0].clientX;
            y0 = e.touches[0].clientY;
            t0 = e.timeStamp;
            deslizo = false;
            moviendo = false;
          }, { passive: true });
          // En modo páginas, un arrastre horizontal es para pasar de página (que Safari no lo use para otra cosa)
          doc.addEventListener('touchmove', (e: TouchEvent) => {
            if (modoRef.current !== 'paginas' || hayTextoElegido() || e.timeStamp - t0 > 600) return;
            const gx = e.touches[0].clientX - x0, gy = e.touches[0].clientY - y0;
            if (moviendo || (Math.abs(gx) > 12 && Math.abs(gx) > Math.abs(gy))) {
              moviendo = true;
              e.preventDefault();
            }
          }, { passive: false });
          const soltar = (e: TouchEvent) => {
            const t = e.changedTouches[0];
            const gx = t.clientX - x0, gy = t.clientY - y0;
            if (hayTextoElegido() || modoRef.current !== 'paginas') return;
            if (Math.abs(gx) > 40 && Math.abs(gx) > Math.abs(gy) * 1.2 && e.timeStamp - t0 < 900) {
              deslizo = true;
              vibrar();
              acciones.current.aMano();
              return gx < 0 ? vista.next() : vista.prev();
            }
            if (gy > 90 && gy > Math.abs(gx) * 1.5) {
              deslizo = true;
              return cerrarConGesto();
            }
          };
          doc.addEventListener('touchend', soltar, { passive: true });
          doc.addEventListener('touchcancel', soltar, { passive: true });
          doc.addEventListener('click', (e: MouseEvent) => {
            if (deslizo) return;
            if (hayTextoElegido()) return;
            const blanco = e.target as HTMLElement;
            if (blanco?.closest?.('.nf-siguiente')) return acciones.current.saltarCapitulo(1);
            if (blanco?.closest?.('a')) return;
            // Posición en la pantalla (el marco del libro es más ancho que la pantalla en modo páginas)
            const marco = contenido.window.frameElement?.getBoundingClientRect();
            const x = (marco?.left ?? 0) + e.clientX;
            const ancho = window.innerWidth;
            if (modoRef.current === 'paginas' && x < ancho * 0.2) return acciones.current.aMano(), vista.prev();
            if (modoRef.current === 'paginas' && x > ancho * 0.8) return acciones.current.aMano(), vista.next();
            if (acciones.current.tocarParrafo(blanco)) return;
            acciones.current.setTocado(null);
            acciones.current.setControles((c) => !c);
          });
          // En modo scroll, al final de cada capítulo: botón para seguir con el próximo
          if (modoRef.current === 'scroll') {
            const boton = doc.createElement('div');
            boton.className = 'nf-siguiente';
            boton.setAttribute('role', 'button');
            boton.textContent = 'Seguir con el capítulo siguiente →';
            doc.body.appendChild(boton);
          }
        });

        vista.on('selected', (cfi: string, contenido: { window: Window }) => {
          const texto = contenido.window.getSelection()?.toString().trim() ?? '';
          if (texto) acciones.current.setSeleccion({ cfi, texto });
        });

        vista.on('relocated', (pos: { start: { cfi: string; href: string; percentage?: number; index: number; displayed?: { page: number; total: number } }; end: { cfi: string } }) => {
          const nav = lb.navigation?.get?.(pos.start.href);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const total = (lb.spine as any)?.length || 1;
          const porcentaje = lb.locations?.length?.() ? lb.locations.percentageFromCfi(pos.start.cfi) : pos.start.index / total;
          setLugar({ cfi: pos.start.cfi, fin: pos.end?.cfi ?? pos.start.cfi, porcentaje: Math.max(0, Math.min(1, porcentaje || 0)), capitulo: nav?.label?.trim() ?? lugarRef.current.capitulo, pagina: pos.start.displayed?.page ?? 0, paginas: pos.start.displayed?.total ?? 0 });
          acciones.current.setSeleccion(null);
        });

        await vista.display(lugarRef.current.cfi || undefined);
        if (!vivo) return;
        setListo(true);
        resaltadosRef.current.forEach((r) => marcarResaltado(r.cfi));

        const nav = await lb.loaded.navigation;
        const lista: Capitulo[] = [];
        const recorrer = (items: { label: string; href: string; subitems?: unknown[] }[], nivel: number) =>
          items.forEach((i) => {
            lista.push({ label: i.label.trim(), href: i.href, nivel });
            if (i.subitems?.length) recorrer(i.subitems as typeof items, nivel + 1);
          });
        recorrer(nav.toc, 0);
        if (vivo) setCapitulos(lista);

        // Posiciones para el porcentaje: se calculan una vez y se guardan
        const conPorcentaje = () => {
          if (!vivo) return;
          const cfi = lugarRef.current.cfi;
          if (cfi) setLugar((l) => ({ ...l, porcentaje: Math.max(0, Math.min(1, lb.locations.percentageFromCfi(cfi) || 0)) }));
        };
        if (ubicaciones.current) {
          lb.locations.load(ubicaciones.current);
          conPorcentaje();
        } else
          lb.locations
            .generate(1200)
            .then(() => {
              ubicaciones.current = lb.locations.save();
              conPorcentaje();
              return actualizarLibro(libro.id, { ubicaciones: ubicaciones.current });
            })
            .catch(() => {});
      } catch {
        if (vivo) setError('No pude abrir este libro. Probá borrarlo y agregarlo de nuevo.');
      }
    })();
    return () => {
      vivo = false;
      dejarDeEscuchar();
      libroAudio.current?.cerrar();
      libroAudio.current = null;
      infoRef.current = null;
      mostrada.current = null;
      setInfo(null);
      guardar();
      motor.current?.libro?.destroy();
      motor.current = null;
      setListo(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo]);

  // Tamaño de letra sin rearmar el libro
  useEffect(() => {
    motor.current?.vista?.themes.fontSize(ESCALA[letra] ?? ESCALA[0]);
  }, [letra]);

  // Guarda la posición unos segundos después de cada cambio de página
  useEffect(() => {
    if (!listo) return;
    const t = setTimeout(guardar, 1500);
    return () => clearTimeout(t);
  }, [lugar, listo, guardar]);

  const cerrarConGesto = () => {
    vibrar();
    Animated.timing(dy, { toValue: Dimensions.get('window').height, duration: 220, useNativeDriver: false }).start(() => acciones.current.onCerrar());
  };

  const resaltar = () => {
    if (!seleccion) return;
    vibrar();
    const nuevo = [...resaltados, { cfi: seleccion.cfi, texto: seleccion.texto.slice(0, 600), creado: new Date().toISOString() }];
    setResaltados(nuevo);
    marcarResaltado(seleccion.cfi);
    actualizarLibro(libro.id, { resaltados: nuevo }).catch(() => {});
    limpiarSeleccion();
  };
  const quitar = (cfi: string) => {
    const nuevo = resaltados.filter((r) => r.cfi !== cfi);
    setResaltados(nuevo);
    motor.current?.vista?.annotations.remove(cfi, 'highlight');
    actualizarLibro(libro.id, { resaltados: nuevo }).catch(() => {});
    setTocado(null);
  };
  const limpiarSeleccion = () => {
    setSeleccion(null);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      motor.current?.vista?.getContents?.().forEach((c: any) => c.window.getSelection()?.removeAllRanges());
    } catch {
      // nada
    }
  };
  const preguntar = (texto: string) => {
    const pedido = `Estoy leyendo «${libro.titulo}»${libro.autor ? ` de ${libro.autor}` : ''}. Este pasaje: «${texto.slice(0, 900)}». Explicámelo con contexto, en español y sin spoilers de lo que viene.`;
    Linking.openURL(`https://claude.ai/new?q=${encodeURIComponent(pedido)}`);
    limpiarSeleccion();
  };
  // En modo scroll se lee un capítulo a la vez: estos botones pasan al anterior o al siguiente
  const saltarCapitulo = (paso: number) => {
    manual.current = Date.now();
    const m = motor.current;
    const i = m?.vista?.location?.start?.index;
    if (!m || typeof i !== 'number') return;
    const destino = m.libro.spine.get(i + paso);
    if (destino) {
      vibrar();
      m.vista.display(destino.href);
    }
  };
  // Botones ‹ ›: en páginas pasan de página; en scroll, de capítulo
  const paso = (p: number) => {
    const v = motor.current?.vista;
    if (!v) return;
    vibrar();
    manual.current = Date.now();
    if (modo === 'scroll') return saltarCapitulo(p);
    return p > 0 ? v.next() : v.prev();
  };
  const ir = (destino: string) => {
    setIndice(false);
    manual.current = Date.now();
    motor.current?.vista?.display(destino);
  };

  const pct = Math.round(lugar.porcentaje * 100);
  const sonando = conAudiolibro ? !!info && info.estado !== 'quieto' : voz.estado !== 'quieto';
  const estadoVoz =
    voz.estado === 'cargando'
      ? voz.progreso > 0 && voz.progreso < 1
        ? `BAJANDO LA VOZ · ${Math.round(voz.progreso * 100)}%`
        : 'PREPARANDO LA VOZ…'
      : voz.estado === 'pausa'
        ? 'EN PAUSA'
        : 'ESCUCHANDO';

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onCerrar} presentationStyle="overFullScreen" statusBarTranslucent>
      <Animated.View style={[st.lector, { transform: [{ translateY: dy }] }]}>
        <View
          ref={caja}
          style={{ position: 'absolute', left: modo === 'paginas' ? 22 : 0, right: modo === 'paginas' ? 22 : 0, top: ins.top + 60, bottom: ins.bottom + 104 }}
        />
        {!listo && !error && (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
            <ActivityIndicator color={color.blush} />
          </View>
        )}
        {error ? (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 30 }]}>
            <Text style={[st.sub, { textAlign: 'center' }]}>{error}</Text>
          </View>
        ) : null}

        {/* Barra superior */}
        {controles && (
          <View style={[st.barraArriba, { top: ins.top + 8 }]}>
            <Redondo icono="atras" etiqueta="Volver a la biblioteca" onPress={onCerrar} />
            <Text style={[st.mono, { flex: 1, textAlign: 'center', color: color.tinta }]} numberOfLines={1}>{libro.titulo.toUpperCase()}</Text>
            {hayVoz() && !sonando && <Redondo icono="escuchar" etiqueta="Escuchar desde esta página" onPress={escuchar} />}
            <Redondo icono="guardar" lleno={!!marcadorAqui} etiqueta={marcadorAqui ? 'Quitar marcador' : 'Poner un marcador en esta página'} onPress={alternarMarcador} />
            <Redondo icono="lista" etiqueta="Índice, resaltados y marcadores" onPress={() => setIndice(true)} />
          </View>
        )}
        {/* Zonas de los costados para pasar de página (funcionan aunque el libro no reciba toques) */}
        {modo === 'paginas' && listo && (
          <>
            <Pressable onPress={() => paso(-1)} style={[st.costado, { left: 0, top: ins.top + 60, bottom: ins.bottom + 104 }]} accessibilityLabel="Página anterior" />
            <Pressable onPress={() => paso(1)} style={[st.costado, { right: 0, top: ins.top + 60, bottom: ins.bottom + 104 }]} accessibilityLabel="Página siguiente" />
          </>
        )}
        {(conAudiolibro ? info?.aviso : voz.aviso) ? (
          <Text style={[st.mono, { position: 'absolute', top: ins.top + 60, left: 20, right: 20, textAlign: 'center', color: color.blush }]}>{conAudiolibro ? info?.aviso : voz.aviso}</Text>
        ) : null}

        {/* Barra inferior: siempre a mano. Si se escucha, el reproductor; si no, pasar página y ajustes */}
        <View style={[st.barraAbajo, { bottom: ins.bottom + 6 }]} pointerEvents="box-none">
          {sonando && info && libroAudio.current ? (
            <BarraAudio
              info={info}
              capitulo={lugar.capitulo}
              lento={libroAudio.current.ritmo > 1}
              onAlternar={escuchar}
              onSaltar={(seg: number) => {
                manual.current = 0;
                void libroAudio.current?.saltar(seg);
              }}
              onIr={(t: number) => {
                manual.current = 0;
                void libroAudio.current?.irA(t);
              }}
              onDetener={dejarDeEscuchar}
            />
          ) : sonando ? (
            <View style={{ gap: 6 }}>
              <Text style={[st.mono, { textAlign: 'center', color: color.blush }]} numberOfLines={1}>
                {estadoVoz}
                {voz.estado !== 'cargando' && lugar.capitulo ? ` · ${lugar.capitulo.toUpperCase()}` : ''}
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'center', alignItems: 'center' }}>
                <Pressable onPress={() => voz.saltar(-1)} style={st.boton} accessibilityLabel="Retroceder unos segundos">
                  <Icono nombre="retroceder" />
                </Pressable>
                <Pressable onPress={escuchar} style={[st.boton, st.botonGrande]} accessibilityLabel={voz.estado === 'hablando' ? 'Pausar' : 'Seguir escuchando'}>
                  <Icono nombre={voz.estado === 'hablando' ? 'pausa' : 'play'} col="#2a1f1e" tam={24} />
                </Pressable>
                <Pressable onPress={() => voz.saltar(1)} style={st.boton} accessibilityLabel="Adelantar unos segundos">
                  <Icono nombre="avanzar" />
                </Pressable>
                <Pressable onPress={dejarDeEscuchar} style={st.boton} accessibilityLabel="Dejar de escuchar">
                  <Icono nombre="detener" />
                </Pressable>
              </View>
              <Text style={[st.mono, { textAlign: 'center', fontSize: 10 }]}>TOCÁ UN PÁRRAFO PARA ESCUCHAR DESDE AHÍ</Text>
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center' }}>
                <Pressable onPress={() => paso(-1)} style={st.boton} accessibilityLabel={modo === 'paginas' ? 'Página anterior' : 'Capítulo anterior'}>
                  <Icono nombre="atras" />
                </Pressable>
                <Pressable onPress={onLetra} style={st.chip} accessibilityLabel={`Tamaño de letra: ${letra + 1} de ${TAM_LETRA.length}`}>
                  <Text style={{ color: color.tinta, fontFamily: fuente.cuerpoMedio, fontSize: 14 + letra * 2 }}>Aa</Text>
                </Pressable>
                {(['paginas', 'scroll'] as ModoLibro[]).map((m) => (
                  <Pressable key={m} onPress={() => m !== modo && (guardar(), onModo(m))} style={[st.chip, modo === m && st.chipOn]} accessibilityState={{ selected: modo === m }}>
                    <Text style={[st.chipTxt, modo === m && { color: '#2a1f1e' }]}>{m === 'paginas' ? 'Páginas' : 'Scroll'}</Text>
                  </Pressable>
                ))}
                <Pressable onPress={() => paso(1)} style={st.boton} accessibilityLabel={modo === 'paginas' ? 'Página siguiente' : 'Capítulo siguiente'}>
                  <Icono nombre="adelante" />
                </Pressable>
              </View>
              <Text style={[st.mono, { textAlign: 'center' }]} numberOfLines={1}>
                {lugar.capitulo ? `${lugar.capitulo.toUpperCase()} · ` : ''}
                {modo === 'paginas' && lugar.paginas > 1 ? `PÁG. ${lugar.pagina} DE ${lugar.paginas} · ` : ''}
                {pct}%
              </Text>
            </View>
          )}
        </View>

        {/* Texto elegido: resaltar o preguntar */}
        {(seleccion || tocado) && (
          <View style={[st.flotante, { bottom: ins.bottom + 110 }]}>
            <Vidrio radio={999} intensidad={40}>
              <View style={st.flotanteIn}>
                {seleccion ? (
                  <>
                    <Pressable onPress={resaltar} hitSlop={8} accessibilityLabel="Resaltar"><Text style={st.accion}>Resaltar</Text></Pressable>
                    <View style={st.sep} />
                    <Pressable onPress={() => preguntar(seleccion.texto)} hitSlop={8} accessibilityLabel="Preguntarle a Claude sobre este pasaje"><Text style={st.accionClara}>Preguntarle a Claude</Text></Pressable>
                  </>
                ) : (
                  <>
                    <Pressable onPress={() => tocado && quitar(tocado)} hitSlop={8} accessibilityLabel="Quitar resaltado"><Text style={st.accion}>Quitar resaltado</Text></Pressable>
                    <View style={st.sep} />
                    <Pressable onPress={() => setTocado(null)} hitSlop={8}><Text style={st.accionClara}>Listo</Text></Pressable>
                  </>
                )}
              </View>
            </Vidrio>
          </View>
        )}

        {indice && (
          <Indice
            capitulos={capitulos}
            resaltados={resaltados}
            marcadores={marcadores}
            onQuitarMarcador={quitarMarcador}
            actual={lugar.capitulo}
            arriba={ins.top}
            abajo={ins.bottom}
            onIr={ir}
            onPreguntar={preguntar}
            onCerrar={() => setIndice(false)}
          />
        )}
      </Animated.View>
    </Modal>
  );
}

function Indice({ capitulos, resaltados, marcadores, onQuitarMarcador, actual, arriba, abajo, onIr, onPreguntar, onCerrar }: { capitulos: Capitulo[]; resaltados: Resaltado[]; marcadores: Marcador[]; onQuitarMarcador: (cfi: string) => void; actual: string; arriba: number; abajo: number; onIr: (d: string) => void; onPreguntar: (t: string) => void; onCerrar: () => void }) {
  const [pestana, setPestana] = useState<'capitulos' | 'resaltados' | 'marcadores'>('capitulos');
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(10,10,9,0.55)' }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onCerrar} accessibilityLabel="Cerrar el índice" />
      <View style={[st.hoja, { bottom: abajo + 12, maxHeight: Dimensions.get('window').height - arriba - 80 }]}>
        <BlurView intensity={50} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(24,25,22,0.72)' }]} />
        <View style={{ flexDirection: 'row', padding: 6, gap: 6 }}>
          {(['capitulos', 'resaltados', 'marcadores'] as const).map((p) => {
            const n = p === 'resaltados' ? resaltados.length : p === 'marcadores' ? marcadores.length : 0;
            return (
              <Pressable key={p} onPress={() => setPestana(p)} style={[st.pestana, pestana === p && st.pestanaOn]} accessibilityState={{ selected: pestana === p }}>
                <Text style={[st.chipTxt, pestana === p && { color: color.oscuro }]} numberOfLines={1}>
                  {p === 'capitulos' ? 'Capítulos' : p === 'resaltados' ? 'Resaltados' : 'Marcadores'}
                  {n ? ` · ${n}` : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 30 }}>
          {pestana === 'capitulos' ? (
            capitulos.length ? (
              capitulos.map((c, i) => (
                <Pressable key={`${c.href}-${i}`} onPress={() => onIr(c.href)} style={[st.filaIndice, { paddingLeft: c.nivel * 14 }]}>
                  <Text style={[st.cuerpo, c.label === actual && { color: color.blush }]} numberOfLines={2}>{c.label}</Text>
                </Pressable>
              ))
            ) : (
              <Text style={[st.sub, { paddingVertical: 14 }]}>Este libro no trae índice.</Text>
            )
          ) : pestana === 'marcadores' ? (
            marcadores.length ? (
              marcadores.map((m) => (
                <View key={m.cfi} style={st.filaIndice}>
                  <Pressable onPress={() => onIr(m.cfi)} accessibilityLabel={`Ir al marcador de ${m.capitulo || 'este libro'}`}>
                    <Text style={[st.mono, { color: color.blush }]}>{m.capitulo ? `${m.capitulo.toUpperCase()} · ` : ''}{Math.round(m.porcentaje * 100)}%</Text>
                    {m.texto ? <Text style={[st.cuerpo, { fontFamily: fuente.lectura, fontSize: 16, marginTop: 4 }]} numberOfLines={2}>{m.texto}…</Text> : null}
                  </Pressable>
                  <Pressable onPress={() => onQuitarMarcador(m.cfi)} hitSlop={6} style={{ marginTop: 6 }} accessibilityLabel="Quitar este marcador">
                    <Text style={st.mono}>QUITAR</Text>
                  </Pressable>
                </View>
              ))
            ) : (
              <Text style={[st.sub, { paddingVertical: 14 }]}>Tocá el marcador de arriba para guardar la página donde estás.</Text>
            )
          ) : resaltados.length ? (
            resaltados.map((r) => (
              <View key={r.cfi} style={st.filaIndice}>
                <Pressable onPress={() => onIr(r.cfi)}>
                  <Text style={[st.cuerpo, { fontFamily: fuente.lectura, fontSize: 16 }]} numberOfLines={4}>“{r.texto}”</Text>
                </Pressable>
                <Pressable onPress={() => onPreguntar(r.texto)} hitSlop={6} style={{ marginTop: 6 }}>
                  <Text style={[st.mono, { color: color.blush }]}>PREGUNTARLE A CLAUDE</Text>
                </Pressable>
              </View>
            ))
          ) : (
            <Text style={[st.sub, { paddingVertical: 14 }]}>Mantené apretado sobre el texto, elegí un fragmento y tocá “Resaltar”.</Text>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

function Redondo({ icono, onPress, etiqueta, lleno, activo }: { icono: string; onPress: () => void; etiqueta: string; lleno?: boolean; activo?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={etiqueta} style={[st.redondo, activo && { borderColor: color.blush }]}>
      <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: activo ? color.blush : 'rgba(255,255,255,0.10)' }]} />
      <Icono nombre={icono} lleno={lleno} col={activo ? '#2a1f1e' : lleno ? color.blush : color.tinta} />
    </Pressable>
  );
}

// Reproductor del audiolibro: línea de tiempo del capítulo (con lo ya armado sombreado), −10 / +30 y pausa
const reloj = (seg: number) => {
  const t = Math.max(0, Math.round(seg));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};

type BarraAudioProps = { info: Info; capitulo: string; lento: boolean; onAlternar: () => void; onSaltar: (seg: number) => void; onIr: (t: number) => void; onDetener: () => void };
function BarraAudio({ info, capitulo, lento, onAlternar, onSaltar, onIr, onDetener }: BarraAudioProps) {
  const linea = useRef<React.ComponentRef<typeof View>>(null);
  const dur = Math.max(info.duracion, 1);
  const pos = Math.min(1, info.tiempo / dur);
  const listo = Math.min(1, Math.max(pos, info.listoHasta / dur));
  const preparando = info.estado === 'preparando';
  const estado = preparando
    ? info.progreso > 0 && info.progreso < 1
      ? `BAJANDO LA VOZ · ${Math.round(info.progreso * 100)}%`
      : 'ARMANDO EL AUDIO…'
    : info.estado === 'pausa'
      ? 'EN PAUSA'
      : info.tiempo < 6
        ? 'TOCÁ UN PÁRRAFO PARA ESCUCHAR DESDE AHÍ'
        : 'ESCUCHANDO';
  const tocarLinea = (e: { nativeEvent: unknown }) => {
    const ev = e.nativeEvent as { pageX?: number; clientX?: number };
    const caja = (linea.current as unknown as HTMLElement | null)?.getBoundingClientRect?.();
    const x = ev.clientX ?? ev.pageX;
    if (!caja || x === undefined || !caja.width) return;
    onIr(((x - caja.left) / caja.width) * info.duracion);
  };
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6 }}>
        <Text style={st.tiempo}>{reloj(info.tiempo)}</Text>
        <Pressable ref={linea} onPress={tocarLinea} hitSlop={{ top: 14, bottom: 14 }} style={st.linea} accessibilityLabel="Línea de tiempo del capítulo: tocá para ir a ese momento">
          <View style={[st.lineaListo, { width: `${listo * 100}%` }]} />
          <View style={[st.lineaHecho, { width: `${pos * 100}%` }]} />
          <View style={[st.lineaPunto, { left: `${pos * 100}%` }]} />
        </Pressable>
        <Text style={st.tiempo}>
          {info.estimada ? '≈' : ''}
          {reloj(info.duracion)}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 12, justifyContent: 'center', alignItems: 'center' }}>
        <Pressable onPress={() => onSaltar(-10)} style={st.boton} accessibilityLabel="Retroceder 10 segundos">
          <Text style={st.salto}>−10</Text>
        </Pressable>
        <Pressable onPress={onAlternar} style={[st.boton, st.botonGrande]} accessibilityLabel={info.estado === 'sonando' ? 'Pausar' : 'Seguir escuchando'}>
          {preparando ? <ActivityIndicator color="#2a1f1e" /> : <Icono nombre={info.estado === 'sonando' ? 'pausa' : 'play'} col="#2a1f1e" tam={24} />}
        </Pressable>
        <Pressable onPress={() => onSaltar(30)} style={st.boton} accessibilityLabel="Adelantar 30 segundos">
          <Text style={st.salto}>+30</Text>
        </Pressable>
        <Pressable onPress={onDetener} style={st.boton} accessibilityLabel="Dejar de escuchar">
          <Icono nombre="detener" />
        </Pressable>
      </View>
      <Text style={[st.mono, { textAlign: 'center', color: color.blush, fontSize: 11 }]} numberOfLines={1}>
        {estado}
        {!preparando && info.estado !== 'pausa' && info.tiempo >= 6 && capitulo ? ` · ${capitulo.toUpperCase()}` : ''}
        {preparando && lento ? ' · TU TELÉFONO VA MÁS LENTO QUE LA LECTURA' : ''}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  hola: { paddingHorizontal: 20, paddingBottom: 20 },
  mono: { fontFamily: fuente.mono, fontSize: 12, color: color.mute, letterSpacing: 0.4 },
  h1: { fontFamily: fuente.tituloFuerte, fontSize: 34, lineHeight: 38, color: color.tinta, letterSpacing: -1, marginTop: 6 },
  h3: { fontFamily: fuente.titulo, fontSize: 21, color: color.tinta, letterSpacing: -0.4 },
  sub: { fontFamily: fuente.cuerpo, fontSize: 15, lineHeight: 21, color: color.mute, marginTop: 6 },
  meta: { fontFamily: fuente.cuerpo, fontSize: 13, color: color.mute },
  cuerpo: { fontFamily: fuente.cuerpo, fontSize: 15, lineHeight: 21, color: color.tinta },
  sec: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 20, paddingBottom: 12 },
  vacio: { flex: 1, paddingHorizontal: 20 },
  frase: { fontFamily: fuente.lectura, fontSize: 18, lineHeight: 27, color: color.lectura },
  tituloLibro: { fontFamily: fuente.titulo, fontSize: 15, lineHeight: 19, color: color.tinta, marginTop: 8 },
  tapa: { borderRadius: 10, overflow: 'hidden', backgroundColor: '#24251f', borderWidth: 1, borderColor: color.borde },
  tapaVacia: { flex: 1, padding: 12, justifyContent: 'flex-end', backgroundColor: '#2b2a26' },
  tapaTitulo: { fontFamily: fuente.lectura, fontSize: 17, lineHeight: 21, color: color.lectura },
  barraProgreso: { position: 'absolute', left: 8, right: 8, bottom: 8, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)' },
  progreso: { height: 3, borderRadius: 2, backgroundColor: color.blush },
  seguir: { borderRadius: 28, overflow: 'hidden', borderWidth: 1, borderColor: color.borde, backgroundColor: '#1b1c19' },
  toast: { position: 'absolute', left: 20, right: 20, maxWidth: 480, alignSelf: 'center' },
  toastIn: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, height: 50, backgroundColor: 'rgba(30,31,28,0.6)' },
  accion: { fontFamily: fuente.cuerpoMedio, fontSize: 15, color: color.blush },
  accionClara: { fontFamily: fuente.cuerpoMedio, fontSize: 15, color: color.tinta },
  lector: { flex: 1, backgroundColor: '#141513' },
  barraArriba: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  barraAbajo: { position: 'absolute', left: 14, right: 14 },
  redondo: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: color.borde },
  boton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: color.borde, backgroundColor: 'rgba(30,31,28,0.75)' },
  salto: { fontFamily: fuente.mono, fontSize: 13, color: color.tinta },
  tiempo: { fontFamily: fuente.mono, fontSize: 11, color: color.mute, minWidth: 40, textAlign: 'center' },
  linea: { flex: 1, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.12)', justifyContent: 'center' },
  lineaListo: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.22)' },
  lineaHecho: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 2, backgroundColor: color.blush },
  lineaPunto: { position: 'absolute', width: 12, height: 12, borderRadius: 6, marginLeft: -6, top: -4, backgroundColor: color.blush },
  botonGrande: { width: 52, height: 52, borderRadius: 26, backgroundColor: color.blush, borderColor: color.blush },
  costado: { position: 'absolute', width: '13%' },
  chip: { height: 34, minWidth: 52, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: color.borde, backgroundColor: 'rgba(30,31,28,0.75)' },
  chipOn: { backgroundColor: color.blush, borderColor: color.blush },
  chipTxt: { fontFamily: fuente.cuerpo, fontSize: 14, color: color.mute },
  flotante: { position: 'absolute', alignSelf: 'center' },
  flotanteIn: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, height: 48, backgroundColor: 'rgba(30,31,28,0.7)' },
  sep: { width: 1, height: 20, backgroundColor: color.borde },
  hoja: { position: 'absolute', left: 12, right: 12, borderRadius: 26, overflow: 'hidden', borderWidth: 1, borderColor: color.borde },
  pestana: { flex: 1, height: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  pestanaOn: { backgroundColor: '#fff' },
  filaIndice: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.borde },
});
