import { BlurView } from 'expo-blur';
import ePub from 'epubjs';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, FlatList, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { actualizarLibro, archivoDe, borrarLibro, elegirArchivo, guardarLibro, hayBiblioteca, Libro, listarLibros, pedirPersistencia, Resaltado } from './biblioteca';
import { TAM_LETRA } from './datos';
import { Boton, Icono, vibrar, Vidrio } from './piezas';
import { color, fuente } from './tema';

export type ModoLibro = 'paginas' | 'scroll';
const web = Platform.OS === 'web';
const ANCHO = Math.min(Dimensions.get('window').width, 520);
// Tamaño de letra del libro para cada paso del botón Aa
const ESCALA = ['119%', '138%', '156%']; // ≈ 19, 22 y 25 px, como en las notas

// Portada guardada como Blob → dirección que puede mostrar una imagen
function usePortada(blob: Blob | null): string | null {
  const url = useMemo(() => (blob && web ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  return url;
}

// ——— Biblioteca ———

type BibliotecaProps = { letra: number; modo: ModoLibro; onLetra: () => void; onModo: (m: ModoLibro) => void };

export function Biblioteca({ letra, modo, onLetra, onModo }: BibliotecaProps) {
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

// ——— Lector de libros ———

type Capitulo = { label: string; href: string; nivel: number };
type Seleccion = { cfi: string; texto: string } | null;

type LectorProps = { libro: Libro; letra: number; modo: ModoLibro; onLetra: () => void; onModo: (m: ModoLibro) => void; onCerrar: () => void };

function LectorLibro({ libro, letra, modo, onLetra, onModo, onCerrar }: LectorProps) {
  const ins = useSafeAreaInsets();
  const caja = useRef<React.ComponentRef<typeof View>>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const motor = useRef<{ libro: any; vista: any } | null>(null);
  const [listo, setListo] = useState(false);
  const [error, setError] = useState('');
  const [controles, setControles] = useState(true);
  const [indice, setIndice] = useState(false);
  const [capitulos, setCapitulos] = useState<Capitulo[]>([]);
  const [lugar, setLugar] = useState({ cfi: libro.cfi, porcentaje: libro.porcentaje, capitulo: libro.capitulo });
  const [resaltados, setResaltados] = useState<Resaltado[]>(libro.resaltados);
  const [seleccion, setSeleccion] = useState<Seleccion>(null);
  const [tocado, setTocado] = useState<string | null>(null); // resaltado tocado, para poder quitarlo
  const lugarRef = useRef(lugar);
  lugarRef.current = lugar;
  const acciones = useRef({ onCerrar, setControles, setSeleccion, setTocado });
  acciones.current = { onCerrar, setControles, setSeleccion, setTocado };
  const resaltadosRef = useRef(resaltados);
  resaltadosRef.current = resaltados;
  const dy = useRef(new Animated.Value(0)).current;
  const modoRef = useRef(modo);
  modoRef.current = modo;
  const ubicaciones = useRef(libro.ubicaciones);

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
          allowScriptedContent: false,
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
        });
        vista.themes.fontSize(ESCALA[letra] ?? ESCALA[0]);

        // Gestos y toques dentro de la página del libro
        vista.hooks.content.register((contenido: { document: Document; window: Window }) => {
          let x0 = 0, y0 = 0, t0 = 0, deslizo = false;
          const doc = contenido.document;
          doc.addEventListener('touchstart', (e: TouchEvent) => {
            x0 = e.touches[0].screenX;
            y0 = e.touches[0].screenY;
            t0 = e.timeStamp;
            deslizo = false;
          }, { passive: true });
          doc.addEventListener('touchend', (e: TouchEvent) => {
            const t = e.changedTouches[0];
            const gx = t.screenX - x0, gy = t.screenY - y0;
            if (contenido.window.getSelection()?.toString()) return;
            if (modoRef.current === 'paginas' && Math.abs(gx) > 50 && Math.abs(gx) > Math.abs(gy) * 1.3 && e.timeStamp - t0 < 800) {
              deslizo = true;
              vibrar();
              return gx < 0 ? vista.next() : vista.prev();
            }
            if (modoRef.current === 'paginas' && gy > 90 && gy > Math.abs(gx) * 1.5) {
              deslizo = true;
              return cerrarConGesto();
            }
          }, { passive: true });
          doc.addEventListener('click', (e: MouseEvent) => {
            if (deslizo) return;
            if (contenido.window.getSelection()?.toString()) return;
            if ((e.target as HTMLElement)?.closest?.('a')) return;
            const ancho = window.innerWidth;
            const x = e.screenX || e.clientX;
            if (modoRef.current === 'paginas' && x < ancho * 0.22) return vista.prev();
            if (modoRef.current === 'paginas' && x > ancho * 0.78) return vista.next();
            acciones.current.setTocado(null);
            acciones.current.setControles((c) => !c);
          });
        });

        vista.on('selected', (cfi: string, contenido: { window: Window }) => {
          const texto = contenido.window.getSelection()?.toString().trim() ?? '';
          if (texto) acciones.current.setSeleccion({ cfi, texto });
        });

        vista.on('relocated', (pos: { start: { cfi: string; href: string; percentage?: number; index: number } }) => {
          const nav = lb.navigation?.get?.(pos.start.href);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const total = (lb.spine as any)?.length || 1;
          const porcentaje = lb.locations?.length?.() ? lb.locations.percentageFromCfi(pos.start.cfi) : pos.start.index / total;
          setLugar({ cfi: pos.start.cfi, porcentaje: Math.max(0, Math.min(1, porcentaje || 0)), capitulo: nav?.label?.trim() ?? lugarRef.current.capitulo });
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
    const m = motor.current;
    const i = m?.vista?.location?.start?.index;
    if (!m || typeof i !== 'number') return;
    const destino = m.libro.spine.get(i + paso);
    if (destino) {
      vibrar();
      m.vista.display(destino.href);
    }
  };
  const ir = (destino: string) => {
    setIndice(false);
    motor.current?.vista?.display(destino);
  };

  const pct = Math.round(lugar.porcentaje * 100);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onCerrar} presentationStyle="overFullScreen" statusBarTranslucent>
      <Animated.View style={[st.lector, { transform: [{ translateY: dy }] }]}>
        <View
          ref={caja}
          style={{ position: 'absolute', left: modo === 'paginas' ? 22 : 0, right: modo === 'paginas' ? 22 : 0, top: ins.top + 60, bottom: ins.bottom + 84 }}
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
            <Redondo icono="lista" etiqueta="Índice y resaltados" onPress={() => setIndice(true)} />
          </View>
        )}

        {/* Barra inferior: progreso y ajustes */}
        <View style={[st.barraAbajo, { bottom: ins.bottom + 8 }]} pointerEvents="box-none">
          {controles ? (
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
                <Pressable onPress={onLetra} style={st.chip} accessibilityLabel={`Tamaño de letra: ${letra + 1} de ${TAM_LETRA.length}`}>
                  <Text style={{ color: color.tinta, fontFamily: fuente.cuerpoMedio, fontSize: 14 + letra * 2 }}>Aa</Text>
                </Pressable>
                {modo === 'scroll' && (
                  <Pressable onPress={() => saltarCapitulo(-1)} style={st.chip} accessibilityLabel="Capítulo anterior">
                    <Text style={st.chipTxt}>‹</Text>
                  </Pressable>
                )}
                {(['paginas', 'scroll'] as ModoLibro[]).map((m) => (
                  <Pressable key={m} onPress={() => m !== modo && (guardar(), onModo(m))} style={[st.chip, modo === m && st.chipOn]} accessibilityState={{ selected: modo === m }}>
                    <Text style={[st.chipTxt, modo === m && { color: '#2a1f1e' }]}>{m === 'paginas' ? 'Páginas' : 'Scroll'}</Text>
                  </Pressable>
                ))}
                {modo === 'scroll' && (
                  <Pressable onPress={() => saltarCapitulo(1)} style={st.chip} accessibilityLabel="Capítulo siguiente">
                    <Text style={st.chipTxt}>›</Text>
                  </Pressable>
                )}
              </View>
              <Text style={[st.mono, { textAlign: 'center' }]} numberOfLines={1}>
                {lugar.capitulo ? `${lugar.capitulo.toUpperCase()} · ` : ''}{pct}%
              </Text>
            </View>
          ) : (
            <Text style={[st.mono, { textAlign: 'center', opacity: 0.7 }]}>{pct}%</Text>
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

function Indice({ capitulos, resaltados, actual, arriba, abajo, onIr, onPreguntar, onCerrar }: { capitulos: Capitulo[]; resaltados: Resaltado[]; actual: string; arriba: number; abajo: number; onIr: (d: string) => void; onPreguntar: (t: string) => void; onCerrar: () => void }) {
  const [pestana, setPestana] = useState<'capitulos' | 'resaltados'>('capitulos');
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(10,10,9,0.55)' }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onCerrar} accessibilityLabel="Cerrar el índice" />
      <View style={[st.hoja, { bottom: abajo + 12, maxHeight: Dimensions.get('window').height - arriba - 80 }]}>
        <BlurView intensity={50} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(24,25,22,0.72)' }]} />
        <View style={{ flexDirection: 'row', padding: 6, gap: 6 }}>
          {(['capitulos', 'resaltados'] as const).map((p) => (
            <Pressable key={p} onPress={() => setPestana(p)} style={[st.pestana, pestana === p && st.pestanaOn]}>
              <Text style={[st.chipTxt, pestana === p && { color: color.oscuro }]}>{p === 'capitulos' ? 'Capítulos' : `Resaltados${resaltados.length ? ` · ${resaltados.length}` : ''}`}</Text>
            </Pressable>
          ))}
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

function Redondo({ icono, onPress, etiqueta }: { icono: string; onPress: () => void; etiqueta: string }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={etiqueta} style={st.redondo}>
      <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(255,255,255,0.10)' }]} />
      <Icono nombre={icono} />
    </Pressable>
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
  barraArriba: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  barraAbajo: { position: 'absolute', left: 14, right: 14 },
  redondo: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: color.borde },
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
