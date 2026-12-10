import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Dimensions, Linking, Modal, PanResponder, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hace, Nota, TAM_LETRA } from './datos';
import { Boton, Icono, useFoto, vibrar, Vidrio } from './piezas';
import { color, fuente, temaDe } from './tema';
import { hayVoz, useVoz } from './voz';

type Comunes = {
  letra: number;
  vozId: string;
  velocidad: number;
  onGuardar: (n: Nota) => void;
  onLetra: () => void;
  onLeida: (id: string, valor: boolean) => void;
};

type Props = Comunes & {
  notas: Nota[]; // la lista tal como se veía al abrir, para pasar de una a otra
  indice: number;
  esGuardada: (id: string) => boolean;
  esLeida: (id: string) => boolean;
  onIndice: (i: number) => void;
  onCerrar: () => void;
};

type Pestana = 'resumen' | 'leer' | 'fuentes';
type Modo = 'h' | 'v' | 'nada' | null;

const ALTO = Dimensions.get('window').height;
const ANCHO = Dimensions.get('window').width;
const nativo = Platform.OS !== 'web';

// La ventana del lector: maneja los gestos y muestra una nota por vez.
// Deslizar a la izquierda: la siguiente. A la derecha: la anterior. Hacia abajo desde arriba: volver.
export function Detalle({ notas, indice, esGuardada, esLeida, onIndice, onCerrar, ...comunes }: Props) {
  const nota = notas[indice];
  const dx = useRef(new Animated.Value(0)).current;
  const dy = useRef(new Animated.Value(0)).current;
  const raiz = useRef<React.ComponentRef<typeof View>>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const arriba = useRef(true); // la nota está scrolleada hasta arriba
  const modo = useRef<Modo>(null);
  const estado = useRef({ indice, total: notas.length });
  estado.current = { indice, total: notas.length };
  const acciones = useRef({ onIndice, onCerrar });
  acciones.current = { onIndice, onCerrar };

  // Lo mismo para el dedo en el iPhone (web) y en la app nativa
  const gesto = useMemo(() => {
    const volver = () => {
      Animated.spring(dx, { toValue: 0, useNativeDriver: nativo, bounciness: 4 }).start();
      Animated.spring(dy, { toValue: 0, useNativeDriver: nativo, bounciness: 4 }).start();
    };
    const pasar = (dir: 1 | -1) => {
      vibrar();
      Animated.timing(dx, { toValue: -dir * ANCHO, duration: 180, useNativeDriver: nativo }).start(() => {
        acciones.current.onIndice(estado.current.indice + dir);
        dx.setValue(dir * ANCHO * 0.35);
        Animated.spring(dx, { toValue: 0, useNativeDriver: nativo, bounciness: 2 }).start();
      });
    };
    const mover = (m: Modo, gx: number, gy: number) => {
      if (m === 'h') {
        const { indice: i, total } = estado.current;
        const tope = (gx > 0 && i === 0) || (gx < 0 && i === total - 1);
        dx.setValue(tope ? gx * 0.25 : gx);
      } else if (m === 'v') dy.setValue(Math.max(0, gy));
    };
    const soltar = (m: Modo, gx: number, gy: number, vx: number, vy: number) => {
      const { indice: i, total } = estado.current;
      if (m === 'h') {
        if ((gx < -70 || vx < -0.5) && i < total - 1) return pasar(1);
        if ((gx > 70 || vx > 0.5) && i > 0) return pasar(-1);
      } else if (m === 'v' && (gy > 110 || (vy > 0.6 && gy > 30))) {
        vibrar();
        Animated.timing(dy, { toValue: ALTO, duration: 220, useNativeDriver: nativo }).start(() => acciones.current.onCerrar());
        return;
      }
      volver();
    };
    return { volver, mover, soltar };
  }, [dx, dy]);

  // App nativa: PanResponder
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => {
          const h = Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy) * 1.8;
          const v = arriba.current && g.dy > 16 && g.dy > Math.abs(g.dx) * 1.8;
          modo.current = h ? 'h' : v ? 'v' : null;
          return h || v;
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => gesto.mover(modo.current, g.dx, g.dy),
        onPanResponderRelease: (_, g) => gesto.soltar(modo.current, g.dx, g.dy, g.vx, g.vy),
        onPanResponderTerminate: gesto.volver,
      }),
    [gesto],
  );

  // Web (iPhone): eventos de toque directos. Safari arranca su propio scroll elástico
  // al tirar hacia abajo; hay que frenarlo en el primer movimiento para que el gesto sea nuestro.
  useEffect(() => {
    if (nativo) return;
    const el = raiz.current as unknown as HTMLElement | null;
    if (!el || !el.addEventListener) return;
    let x0 = 0, y0 = 0, gx = 0, gy = 0, ultX = 0, ultY = 0, ultT = 0, vx = 0, vy = 0;
    const alto = () => {
      const s = scroll.current as unknown as { getScrollableNode?: () => HTMLElement } | null;
      const nodo = s?.getScrollableNode?.();
      return !nodo || nodo.scrollTop <= 0;
    };
    const inicio = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        modo.current = 'nada';
        return;
      }
      x0 = ultX = e.touches[0].clientX;
      y0 = ultY = e.touches[0].clientY;
      ultT = e.timeStamp;
      gx = gy = vx = vy = 0;
      modo.current = null;
    };
    const mueve = (e: TouchEvent) => {
      if (modo.current === 'nada' || e.touches.length !== 1) return;
      const t = e.touches[0];
      gx = t.clientX - x0;
      gy = t.clientY - y0;
      const dt = Math.max(1, e.timeStamp - ultT);
      vx = (t.clientX - ultX) / dt;
      vy = (t.clientY - ultY) / dt;
      ultX = t.clientX;
      ultY = t.clientY;
      ultT = e.timeStamp;
      if (modo.current === null) {
        const enTope = alto();
        // Antes de decidir: frenar el rebote de Safari si tira hacia abajo estando arriba
        if (e.cancelable && ((enTope && gy > 0 && gy >= Math.abs(gx)) || Math.abs(gx) > Math.abs(gy))) e.preventDefault();
        if (Math.abs(gx) < 8 && Math.abs(gy) < 8) return;
        if (Math.abs(gx) > Math.abs(gy) * 1.4) modo.current = 'h';
        else if (gy > 0 && enTope) modo.current = 'v';
        else modo.current = 'nada';
      }
      if (modo.current === 'h' || modo.current === 'v') {
        if (e.cancelable) e.preventDefault();
        gesto.mover(modo.current, gx, gy);
      }
    };
    const fin = () => {
      if (modo.current === 'h' || modo.current === 'v') gesto.soltar(modo.current, gx, gy, vx, vy);
      modo.current = null;
    };
    const cancela = () => {
      if (modo.current === 'h' || modo.current === 'v') gesto.volver();
      modo.current = null;
    };
    el.addEventListener('touchstart', inicio, { passive: true });
    el.addEventListener('touchmove', mueve, { passive: false });
    el.addEventListener('touchend', fin);
    el.addEventListener('touchcancel', cancela);
    return () => {
      el.removeEventListener('touchstart', inicio);
      el.removeEventListener('touchmove', mueve);
      el.removeEventListener('touchend', fin);
      el.removeEventListener('touchcancel', cancela);
    };
  }, [gesto]);

  if (!nota) return null;
  const escala = dy.interpolate({ inputRange: [0, ALTO], outputRange: [1, 0.85], extrapolate: 'clamp' });
  const radio = dy.interpolate({ inputRange: [0, 60], outputRange: [0, 28], extrapolate: 'clamp' });
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onCerrar} presentationStyle="overFullScreen" statusBarTranslucent>
      <Animated.View
        ref={raiz}
        {...(nativo ? pan.panHandlers : {})}
        style={[st.raiz, { borderRadius: radio, overflow: 'hidden', transform: [{ translateX: dx }, { translateY: dy }, { scale: escala }] }]}
      >
        <Lector
          key={nota.id}
          nota={nota}
          scroll={scroll}
          posicion={`${indice + 1} de ${notas.length}`}
          siguiente={notas[indice + 1]}
          guardada={esGuardada(nota.id)}
          leida={esLeida(nota.id)}
          relacionadas={relacionadasDe(notas, indice)}
          onIr={onIndice}
          onArriba={(a) => (arriba.current = a)}
          onSiguiente={() => onIndice(indice + 1)}
          onCerrar={onCerrar}
          {...comunes}
        />
      </Animated.View>
    </Modal>
  );
}

// Notas de la misma lista que comparten etiquetas (o tema), sin repetir la siguiente
const plano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function relacionadasDe(notas: Nota[], indice: number) {
  const n = notas[indice];
  const mias = new Set(n.etiquetas.map(plano));
  return notas
    .map((x, i) => ({ nota: x, indice: i, puntos: x.etiquetas.filter((e) => mias.has(plano(e))).length * 2 + (x.tema === n.tema ? 1 : 0) }))
    .filter((x) => x.indice !== indice && x.indice !== indice + 1 && x.puntos >= 1)
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, 3);
}

type LectorProps = Comunes & {
  nota: Nota;
  scroll: React.RefObject<React.ComponentRef<typeof ScrollView> | null>;
  posicion: string;
  siguiente?: Nota;
  guardada: boolean;
  leida: boolean;
  relacionadas: { nota: Nota; indice: number }[];
  onIr: (i: number) => void;
  onArriba: (a: boolean) => void;
  onSiguiente: () => void;
  onCerrar: () => void;
};

function Lector({ nota, scroll, posicion, siguiente, guardada, leida, relacionadas, onIr, letra, vozId, velocidad, onGuardar, onLetra, onLeida, onArriba, onSiguiente, onCerrar }: LectorProps) {
  const [pestana, setPestana] = useState<Pestana>('resumen');
  const ins = useSafeAreaInsets();
  const yLeer = useRef(0);
  const yParrafos = useRef<number[]>([]);
  // Lo que se escucha: el título y después el texto completo (o el resumen si no hay texto)
  const paraEscuchar = useMemo(() => [nota.titulo, ...(nota.texto.length ? nota.texto : nota.resumen)], [nota]);
  const voz = useVoz(paraEscuchar, vozId, velocidad);
  const foto = useFoto(nota);

  // Leída: cuando llegás al final, cuando termina de escucharla o si abrís la original.
  // Se marca una sola vez por visita: si la desmarcás, no se vuelve a marcar sola.
  const marcada = useRef(leida);
  const [recien, setRecien] = useState(false); // para animar el check solo cuando se marca ahora
  const marcar = () => {
    if (marcada.current) return;
    marcada.current = true;
    setRecien(true);
    vibrar();
    onLeida(nota.id, true);
  };
  const yFin = useRef(0);
  const revisarFinal = (y: number, alto = ALTO) => {
    if (yFin.current > 0 && y + alto >= yFin.current + 70) marcar();
  };
  // En la web se escucha el scroll de la página directamente (el de React Native Web no siempre avisa)
  useEffect(() => {
    if (nativo) return;
    const s = scroll.current as unknown as { getScrollableNode?: () => HTMLElement } | null;
    const nodo = s?.getScrollableNode?.();
    if (!nodo) return;
    const alMover = () => {
      onArriba(nodo.scrollTop <= 4);
      revisarFinal(nodo.scrollTop, nodo.clientHeight || ALTO);
    };
    nodo.addEventListener('scroll', alMover, { passive: true });
    return () => nodo.removeEventListener('scroll', alMover);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Si termina de escucharla entera, cuenta como leída y baja hasta el final
  const ultimo = useRef(-1);
  useEffect(() => {
    if (voz.estado !== 'quieto') {
      ultimo.current = voz.actual;
      return;
    }
    if (ultimo.current === paraEscuchar.length - 1) {
      marcar();
      scroll.current?.scrollTo({ y: Math.max(0, yFin.current - ALTO * 0.4), animated: true });
    }
    ultimo.current = -1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voz.estado, voz.actual]);

  // Mientras escucha, la pantalla acompaña: el párrafo que suena queda arriba
  const sonando = voz.estado === 'hablando' || voz.estado === 'pausa';
  useEffect(() => {
    if (!sonando || pestana !== 'leer') return;
    const y = voz.actual <= 0 ? yLeer.current : yLeer.current + (yParrafos.current[voz.actual - 1] ?? 0);
    scroll.current?.scrollTo({ y: Math.max(0, y - ins.top - 90), animated: true });
  }, [voz.actual, sonando, pestana, ins.top]);

  const t = temaDe(nota.tema);
  const hayTexto = nota.texto.length > 0;
  // Lo que se lee en la pestaña Leer: el texto, o el resumen si no se pudo traer
  const parrafos = hayTexto ? nota.texto : nota.resumen;
  const abrirOriginal = () => (marcar(), WebBrowser.openBrowserAsync(nota.url, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET }));
  const fuentes = [{ fuente: nota.fuente, url: nota.url, publicada: nota.publicada }, ...nota.grupo];
  const tamLetra = TAM_LETRA[letra] ?? TAM_LETRA[0];
  const tamCuerpo = 16 + letra * 2;

  return (
    <View style={StyleSheet.absoluteFill}>
        {/* Fondo: la misma foto, muy desenfocada */}
        <Image source={foto.src} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={40} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(14,14,13,0.55)' }]} />

        <ScrollView
          ref={scroll}
          contentContainerStyle={{ paddingBottom: ins.bottom + 60 }}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={nativo ? (e) => {
            const { contentOffset, layoutMeasurement } = e.nativeEvent;
            onArriba(contentOffset.y <= 4);
            revisarFinal(contentOffset.y, layoutMeasurement.height || ALTO);
          } : undefined}
        >
          <View style={{ height: Math.min(ALTO * 0.55, 480) }}>
            <Image source={foto.src} onError={foto.onError} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} />
            <LinearGradient colors={['rgba(14,14,13,0)', 'rgba(14,14,13,0)', 'rgba(14,14,13,0.9)']} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
          </View>

          <View style={st.cabeza}>
            <Text style={st.mono}>{t.nombre.toUpperCase()} · {nota.fuente}</Text>
            <Text style={st.titulo}>{nota.titulo}</Text>
            <Text style={st.meta}>
              {hace(nota.publicada)} · {nota.minutos} min{nota.idioma_original !== 'es' ? ' · traducida del inglés' : ''}
            </Text>

            <Vidrio radio={999} style={st.pestanas}>
              <View style={{ flexDirection: 'row', padding: 4 }}>
                {(['resumen', 'leer', 'fuentes'] as Pestana[]).map((p) => (
                  <Pressable key={p} onPress={() => setPestana(p)} style={[st.pestana, pestana === p && st.pestanaOn]} accessibilityRole="tab" accessibilityState={{ selected: pestana === p }}>
                    <Text style={[st.pestanaTxt, pestana === p && { color: color.oscuro, fontFamily: fuente.cuerpoFuerte }]}>
                      {p === 'resumen' ? 'Resumen' : p === 'leer' ? 'Leer' : 'Fuentes'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </Vidrio>
          </View>

          {pestana === 'resumen' && (
            <>
              <Vidrio style={st.panel}>
                <View style={{ padding: 20, gap: 12 }}>
                  {nota.resumen.map((r, i) => (
                    <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
                      <View style={[st.vineta, { backgroundColor: t.color }]} />
                      <Text style={[st.cuerpo, { fontSize: tamCuerpo, lineHeight: tamCuerpo * 1.5 }]}>{r}</Text>
                    </View>
                  ))}
                </View>
              </Vidrio>
              {nota.etiquetas.length > 0 && (
                <View style={st.etiquetas}>
                  {nota.etiquetas.map((e) => (
                    <Text key={e} style={st.etiq}>{e}</Text>
                  ))}
                </View>
              )}
              <View style={st.cta}>
                {hayTexto ? (
                  <Boton claro texto="Leer completa aquí" onPress={() => setPestana('leer')} />
                ) : (
                  <Boton claro texto="Abrir la nota original" icono="afuera" onPress={abrirOriginal} />
                )}
              </View>
            </>
          )}

          {pestana === 'leer' && (
            <View style={{ paddingHorizontal: 22, paddingTop: 8 }} onLayout={(e) => (yLeer.current = e.nativeEvent.layout.y)}>
              <View style={st.barraLectura}>
                <Text style={st.mono}>{!hayTexto ? 'SOLO RESUMEN' : nota.breve ? 'VERSIÓN BREVE' : `${nota.minutos} min de lectura`}</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {voz.estado !== 'quieto' && (
                    <Pressable onPress={voz.detener} style={st.aa} accessibilityLabel="Dejar de escuchar">
                      <Icono nombre="cerrar" tam={18} />
                    </Pressable>
                  )}
                  {hayVoz() && (
                    <Pressable
                      onPress={voz.alternar}
                      style={[st.aa, voz.estado !== 'quieto' && { backgroundColor: color.blush, borderColor: color.blush }]}
                      accessibilityLabel={voz.estado === 'hablando' ? 'Pausar' : voz.estado === 'pausa' ? 'Seguir escuchando' : 'Escuchar la nota'}
                    >
                      <Icono
                        nombre={voz.estado === 'hablando' ? 'pausa' : voz.estado === 'pausa' ? 'play' : 'escuchar'}
                        tam={18}
                        col={voz.estado !== 'quieto' ? '#2a1f1e' : color.tinta}
                      />
                    </Pressable>
                  )}
                  <Pressable onPress={onLetra} style={st.aa} accessibilityLabel={`Tamaño de letra: ${letra + 1} de ${TAM_LETRA.length}. Tocá para cambiarlo`}>
                    <Text style={{ color: color.tinta, fontFamily: fuente.cuerpoMedio, fontSize: 14 + letra * 2 }}>Aa</Text>
                    <View style={st.puntosLetra}>
                      {TAM_LETRA.map((_, i) => (
                        <View key={i} style={[st.puntoLetra, i <= letra && { backgroundColor: color.blush }]} />
                      ))}
                    </View>
                  </Pressable>
                </View>
              </View>
              {voz.aviso ? <Text style={[st.mono, { marginBottom: 12, color: color.blush }]}>{voz.aviso}</Text> : null}
              {voz.estado !== 'quieto' && (
                <Text style={[st.mono, { marginBottom: 12, color: color.blush }]}>
                  {voz.estado === 'cargando' ? (voz.progreso > 0 && voz.progreso < 1 ? `BAJANDO LA VOZ · ${Math.round(voz.progreso * 100)}%` : 'PREPARANDO LA VOZ…') : voz.estado === 'pausa' ? 'EN PAUSA' : voz.actual <= 0 ? 'ESCUCHANDO EL TÍTULO' : `ESCUCHANDO · PÁRRAFO ${voz.actual} DE ${parrafos.length}`}
                </Text>
              )}
              {nota.breve && hayTexto && (
                <Text style={[st.aviso, { marginBottom: 16 }]}>
                  La nota original es larga: esto es una versión breve traducida, fiel a lo que dice. La completa está en “Ver la original”.
                </Text>
              )}
              {parrafos.map((p, i) => (
                  <Text
                    key={i}
                    onLayout={(e) => (yParrafos.current[i] = e.nativeEvent.layout.y)}
                    style={[st.lectura, { fontSize: tamLetra, lineHeight: tamLetra * 1.62 }, voz.estado !== 'quieto' && voz.actual !== i + 1 && { opacity: 0.45 }]}>
                    {i === 0 ? <Text style={{ color: color.blush, fontSize: tamLetra * 1.5 }}>{p.slice(0, 1)}</Text> : null}
                    {i === 0 ? p.slice(1) : p}
                  </Text>
              ))}
              {!hayTexto && (
                <Text style={[st.aviso, { marginTop: 4 }]}>
                  Esta vez no pude traer el texto completo (la nota es muy larga o tiene muro de pago), así que te dejo el resumen. La original se abre sin salir de Nenúfar.
                </Text>
              )}
              <View style={[st.cta, { marginTop: 10 }]}>
                <Boton texto="Ver la original" icono="afuera" onPress={abrirOriginal} />
              </View>
            </View>
          )}

          {pestana === 'fuentes' && (
            <Vidrio style={st.panel}>
              <View style={{ paddingHorizontal: 20, paddingVertical: 6 }}>
                {fuentes.map((f, i) => (
                  <Pressable
                    key={f.url}
                    onPress={() => WebBrowser.openBrowserAsync(f.url)}
                    style={[st.filaFuente, i < fuentes.length - 1 && { borderBottomWidth: 1, borderBottomColor: color.borde }]}
                  >
                    <Text style={[st.cuerpo, { flex: 1 }]}>{f.fuente}</Text>
                    <Text style={st.meta}>{f.publicada ? hace(f.publicada) : ''}</Text>
                    <Icono nombre="afuera" tam={16} col={color.mute} />
                  </Pressable>
                ))}
              </View>
            </Vidrio>
          )}

          <View onLayout={(e) => {
            yFin.current = e.nativeEvent.layout.y;
            revisarFinal(0);
          }}>
            <FinDeNota leida={leida} animar={recien} onAlternar={() => {
              marcada.current = true;
              setRecien(!leida);
              if (!leida) vibrar();
              onLeida(nota.id, !leida);
            }} />
          </View>

          <SaberMas nota={nota} relacionadas={relacionadas} onIr={onIr} />

          {siguiente && (
            <Pressable onPress={onSiguiente} style={st.siguiente} accessibilityLabel={`Siguiente nota: ${siguiente.titulo}`}>
              <Vidrio radio={24}>
                <View style={{ padding: 18, gap: 6 }}>
                  <Text style={st.mono}>SIGUIENTE · O DESLIZÁ HACIA LA IZQUIERDA</Text>
                  <Text style={st.sigTit} numberOfLines={2}>{siguiente.titulo}</Text>
                  <Text style={st.meta}>{siguiente.fuente} · {siguiente.minutos} min</Text>
                </View>
              </Vidrio>
            </Pressable>
          )}
        </ScrollView>

        {/* Barra superior flotante */}
        <View style={[st.barra, { top: ins.top + 10 }]}>
          <Redondo icono="atras" onPress={onCerrar} etiqueta="Volver" />
          <View style={st.posicion} pointerEvents="none">
            <Text style={[st.mono, { color: color.tinta }]}>{posicion.toUpperCase()}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Redondo icono="compartir" etiqueta="Compartir" onPress={() => Share.share({ message: `${nota.titulo}\n${nota.url}` })} />
            <Redondo
              icono="guardar"
              lleno={guardada}
              etiqueta={guardada ? 'Quitar de guardados' : 'Guardar'}
              onPress={() => {
                vibrar();
                onGuardar(nota);
              }}
            />
          </View>
        </View>
    </View>
  );
}

// Final de la nota: check que se dibuja cuando queda leída, con "Deshacer" por si acaso
function FinDeNota({ leida, animar, onAlternar }: { leida: boolean; animar: boolean; onAlternar: () => void }) {
  const a = useRef(new Animated.Value(leida && !animar ? 1 : 0)).current;
  useEffect(() => {
    if (!leida) {
      a.setValue(0);
      return;
    }
    if (!animar) {
      a.setValue(1);
      return;
    }
    a.setValue(0);
    Animated.spring(a, { toValue: 1, useNativeDriver: nativo, friction: 5, tension: 70 }).start();
  }, [leida, animar, a]);
  const escala = a.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  const giro = a.interpolate({ inputRange: [0, 1], outputRange: ['-90deg', '0deg'] });
  return (
    <View style={st.fin} accessibilityLiveRegion="polite">
      <View style={st.finCirculo}>
        <Animated.View style={[StyleSheet.absoluteFill, st.finLleno, { opacity: a, transform: [{ scale: escala }] }]} />
        <Animated.View style={{ opacity: a, transform: [{ scale: escala }, { rotate: giro }] }}>
          <Icono nombre="check" tam={30} col="#1d2016" />
        </Animated.View>
      </View>
      <Text style={st.finTit}>{leida ? 'Leída' : 'Llegaste al final'}</Text>
      <Text style={st.meta}>{leida ? 'Pasa a la sección Leídas.' : 'La dejaste como no leída.'}</Text>
      <Pressable onPress={onAlternar} hitSlop={10} style={st.finBoton} accessibilityLabel={leida ? 'Deshacer: marcar como no leída' : 'Marcar como leída'}>
        <Text style={st.finBotonTxt}>{leida ? 'Deshacer' : 'Marcar como leída'}</Text>
      </Pressable>
    </View>
  );
}

// "Quiero saber más": preguntarle a Claude, buscar en la web o seguir con notas parecidas
function SaberMas({ nota, relacionadas, onIr }: { nota: Nota; relacionadas: { nota: Nota; indice: number }[]; onIr: (i: number) => void }) {
  const consulta = nota.consulta?.trim() || nota.titulo;
  const preguntar = () => {
    const pedido =
      `Leí esta nota: «${nota.titulo}» (${nota.fuente}, ${nota.url}). ` +
      'Contame más sobre el tema en español, con fuentes recientes: contexto, qué cambia y por qué importa para alguien que trabaja en diseño y marketing en Argentina, y qué conviene seguir mirando.';
    Linking.openURL(`https://claude.ai/new?q=${encodeURIComponent(pedido)}`);
  };
  const buscar = () => WebBrowser.openBrowserAsync(`https://www.google.com/search?q=${encodeURIComponent(consulta)}`);
  return (
    <Vidrio style={st.saber} radio={24}>
      <View style={{ padding: 18, gap: 12 }}>
        <Text style={st.mono}>¿QUERÉS SABER MÁS?</Text>
        <View style={{ gap: 10 }}>
          <Pressable onPress={preguntar} style={[st.saberBtn, st.saberBtnOn]} accessibilityLabel="Preguntarle a Claude sobre este tema">
            <Text style={[st.saberTxt, { color: '#2a1f1e' }]}>Preguntarle a Claude</Text>
          </Pressable>
          <Pressable onPress={buscar} style={st.saberBtn} accessibilityLabel={`Buscar en la web: ${consulta}`}>
            <Icono nombre="buscar" tam={16} />
            <Text style={st.saberTxt}>Buscar en Google</Text>
          </Pressable>
        </View>
        {relacionadas.length > 0 && (
          <View style={{ gap: 2, marginTop: 4 }}>
            <Text style={st.mono}>EN ESTA EDICIÓN</Text>
            {relacionadas.map((r) => (
              <Pressable key={r.nota.id} onPress={() => onIr(r.indice)} style={st.relacionada}>
                <Text style={[st.cuerpo, { fontSize: 15, lineHeight: 21 }]} numberOfLines={2}>{r.nota.titulo}</Text>
                <Text style={st.meta}>{r.nota.fuente} · {r.nota.minutos} min</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </Vidrio>
  );
}

function Redondo({ icono, onPress, etiqueta, lleno }: { icono: string; onPress: () => void; etiqueta: string; lleno?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={etiqueta} style={st.redondo}>
      <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(255,255,255,0.12)' }]} />
      <Icono nombre={icono} lleno={lleno} col={lleno ? color.blush : color.tinta} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: '#111' },
  cabeza: { marginTop: -80, paddingHorizontal: 22, alignItems: 'center', gap: 10 },
  mono: { fontFamily: fuente.mono, fontSize: 12, color: color.mute, letterSpacing: 0.4 },
  titulo: { fontFamily: fuente.titulo, fontSize: 30, lineHeight: 33, color: color.tinta, textAlign: 'center', letterSpacing: -0.6 },
  meta: { fontFamily: fuente.cuerpo, fontSize: 14, color: color.mute },
  pestanas: { alignSelf: 'stretch', marginTop: 8 },
  pestana: { flex: 1, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  pestanaOn: { backgroundColor: '#fff' },
  pestanaTxt: { fontFamily: fuente.cuerpo, fontSize: 15, color: color.mute },
  panel: { marginHorizontal: 20, marginTop: 14 },
  vineta: { width: 6, height: 6, borderRadius: 3, marginTop: 9 },
  cuerpo: { flex: 1, fontFamily: fuente.cuerpo, fontSize: 16, lineHeight: 24, color: color.tinta },
  etiquetas: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 20, marginTop: 14, justifyContent: 'center' },
  etiq: { fontFamily: fuente.mono, fontSize: 12, color: color.mute, borderWidth: 1, borderColor: color.borde, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  cta: { alignItems: 'center', marginTop: 22 },
  barraLectura: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  aa: { height: 40, minWidth: 52, borderRadius: 999, borderWidth: 1, borderColor: color.borde, backgroundColor: color.vidrio, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  lectura: { fontFamily: fuente.lectura, color: color.lectura, marginBottom: 16 },
  filaFuente: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13 },
  siguiente: { marginHorizontal: 20, marginTop: 14 },
  aviso: { fontFamily: fuente.cuerpo, fontSize: 14, lineHeight: 20, color: color.mute, borderLeftWidth: 2, borderLeftColor: color.blush, paddingLeft: 12 },
  saber: { marginHorizontal: 20, marginTop: 26 },
  saberBtn: { minHeight: 46, borderRadius: 999, borderWidth: 1, borderColor: color.borde, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12 },
  saberBtnOn: { backgroundColor: color.blush, borderColor: color.blush },
  saberTxt: { fontFamily: fuente.cuerpoMedio, fontSize: 14, color: color.tinta, textAlign: 'center' },
  relacionada: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: color.borde, gap: 2 },
  fin: { alignItems: 'center', marginTop: 40, gap: 6 },
  finCirculo: { width: 64, height: 64, borderRadius: 32, borderWidth: 1.5, borderColor: color.salvia, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  finLleno: { borderRadius: 32, backgroundColor: color.salvia },
  finTit: { fontFamily: fuente.titulo, fontSize: 20, color: color.tinta },
  finBoton: { marginTop: 6, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: color.borde },
  finBotonTxt: { fontFamily: fuente.cuerpoMedio, fontSize: 14, color: color.blush },
  puntosLetra: { flexDirection: 'row', gap: 3, marginTop: 2 },
  puntoLetra: { width: 4, height: 4, borderRadius: 2, backgroundColor: color.borde },
  sigTit: { fontFamily: fuente.titulo, fontSize: 19, lineHeight: 23, color: color.tinta },
  posicion: { alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(14,14,13,0.45)' },
  barra: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', justifyContent: 'space-between' },
  redondo: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: color.borde },
});
