import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Dimensions, Modal, PanResponder, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hace, Nota } from './datos';
import { Boton, Icono, useFoto, vibrar, Vidrio } from './piezas';
import { color, fuente, temaDe } from './tema';
import { hayVoz, useVoz } from './voz';

type Comunes = {
  letraGrande: boolean;
  vozId: string;
  velocidad: number;
  onGuardar: (n: Nota) => void;
  onLetra: () => void;
  onLeida: (id: string) => void;
};

type Props = Comunes & {
  notas: Nota[]; // la lista tal como se veía al abrir, para pasar de una a otra
  indice: number;
  esGuardada: (id: string) => boolean;
  onIndice: (i: number) => void;
  onCerrar: () => void;
};

type Pestana = 'resumen' | 'leer' | 'fuentes';

const ALTO = Dimensions.get('window').height;
const ANCHO = Dimensions.get('window').width;
const nativo = Platform.OS !== 'web';
// Cuenta como leída si queda abierta este tiempo (así un toque sin querer no cuenta)
const SEGUNDOS_LEIDA = 6;

// La ventana del lector: maneja los gestos y muestra una nota por vez.
// Deslizar a la izquierda: la siguiente. A la derecha: la anterior. Hacia abajo desde arriba: volver.
export function Detalle({ notas, indice, esGuardada, onIndice, onCerrar, ...comunes }: Props) {
  const nota = notas[indice];
  const dx = useRef(new Animated.Value(0)).current;
  const dy = useRef(new Animated.Value(0)).current;
  const arriba = useRef(true); // la nota está scrolleada hasta arriba
  const modo = useRef<'h' | 'v' | null>(null);
  const estado = useRef({ indice, total: notas.length });
  estado.current = { indice, total: notas.length };
  const acciones = useRef({ onIndice, onCerrar });
  acciones.current = { onIndice, onCerrar };

  const pan = useMemo(() => {
    const volver = () => {
      Animated.spring(dx, { toValue: 0, useNativeDriver: nativo, bounciness: 4 }).start();
      Animated.spring(dy, { toValue: 0, useNativeDriver: nativo, bounciness: 4 }).start();
    };
    const pasar = (dir: 1 | -1) => {
      Animated.timing(dx, { toValue: -dir * ANCHO, duration: 180, useNativeDriver: nativo }).start(() => {
        acciones.current.onIndice(estado.current.indice + dir);
        dx.setValue(dir * ANCHO * 0.35);
        Animated.spring(dx, { toValue: 0, useNativeDriver: nativo, bounciness: 2 }).start();
      });
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => {
        const h = Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy) * 1.8;
        const v = arriba.current && g.dy > 16 && g.dy > Math.abs(g.dx) * 1.8;
        modo.current = h ? 'h' : v ? 'v' : null;
        return h || v;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        if (modo.current === 'h') {
          const { indice: i, total } = estado.current;
          const tope = (g.dx > 0 && i === 0) || (g.dx < 0 && i === total - 1);
          dx.setValue(tope ? g.dx * 0.25 : g.dx);
        } else if (modo.current === 'v') dy.setValue(Math.max(0, g.dy));
      },
      onPanResponderRelease: (_, g) => {
        const { indice: i, total } = estado.current;
        if (modo.current === 'h') {
          if ((g.dx < -70 || g.vx < -0.5) && i < total - 1) return pasar(1);
          if ((g.dx > 70 || g.vx > 0.5) && i > 0) return pasar(-1);
        } else if (modo.current === 'v' && (g.dy > 110 || g.vy > 0.8)) {
          Animated.timing(dy, { toValue: ALTO, duration: 200, useNativeDriver: nativo }).start(() => acciones.current.onCerrar());
          return;
        }
        volver();
      },
      onPanResponderTerminate: volver,
    });
  }, [dx, dy]);

  if (!nota) return null;
  const escala = dy.interpolate({ inputRange: [0, ALTO], outputRange: [1, 0.85], extrapolate: 'clamp' });
  const radio = dy.interpolate({ inputRange: [0, 60], outputRange: [0, 28], extrapolate: 'clamp' });
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onCerrar} presentationStyle="overFullScreen" statusBarTranslucent>
      <Animated.View
        {...pan.panHandlers}
        style={[st.raiz, { borderRadius: radio, overflow: 'hidden', transform: [{ translateX: dx }, { translateY: dy }, { scale: escala }] }]}
      >
        <Lector
          key={nota.id}
          nota={nota}
          posicion={`${indice + 1} de ${notas.length}`}
          siguiente={notas[indice + 1]}
          guardada={esGuardada(nota.id)}
          onArriba={(a) => (arriba.current = a)}
          onSiguiente={() => onIndice(indice + 1)}
          onCerrar={onCerrar}
          {...comunes}
        />
      </Animated.View>
    </Modal>
  );
}

type LectorProps = Comunes & {
  nota: Nota;
  posicion: string;
  siguiente?: Nota;
  guardada: boolean;
  onArriba: (a: boolean) => void;
  onSiguiente: () => void;
  onCerrar: () => void;
};

function Lector({ nota, posicion, siguiente, guardada, letraGrande, vozId, velocidad, onGuardar, onLetra, onLeida, onArriba, onSiguiente, onCerrar }: LectorProps) {
  const [pestana, setPestana] = useState<Pestana>('resumen');
  const ins = useSafeAreaInsets();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const yLeer = useRef(0);
  const yParrafos = useRef<number[]>([]);
  // Lo que se escucha: el título y después el texto completo (o el resumen si no hay texto)
  const paraEscuchar = useMemo(() => [nota.titulo, ...(nota.texto.length ? nota.texto : nota.resumen)], [nota]);
  const voz = useVoz(paraEscuchar, vozId, velocidad);
  const foto = useFoto(nota);

  // Leída: si queda abierta unos segundos, si la escuchás o si abrís la original
  const marcada = useRef(false);
  const marcar = () => {
    if (marcada.current) return;
    marcada.current = true;
    onLeida(nota.id);
  };
  useEffect(() => {
    const t = setTimeout(marcar, SEGUNDOS_LEIDA * 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (voz.estado !== 'quieto') marcar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voz.estado]);

  // Mientras escucha, la pantalla acompaña: el párrafo que suena queda arriba
  const sonando = voz.estado === 'hablando' || voz.estado === 'pausa';
  useEffect(() => {
    if (!sonando || pestana !== 'leer' || !nota.texto.length) return;
    const y = voz.actual <= 0 ? yLeer.current : yLeer.current + (yParrafos.current[voz.actual - 1] ?? 0);
    scroll.current?.scrollTo({ y: Math.max(0, y - ins.top - 90), animated: true });
  }, [voz.actual, sonando, pestana, nota.texto.length, ins.top]);

  const t = temaDe(nota.tema);
  const hayTexto = nota.texto.length > 0;
  const abrirOriginal = () => (marcar(), WebBrowser.openBrowserAsync(nota.url, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET }));
  const fuentes = [{ fuente: nota.fuente, url: nota.url, publicada: nota.publicada }, ...nota.grupo];
  const tamLetra = letraGrande ? 22 : 19;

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
          onScroll={(e) => onArriba(e.nativeEvent.contentOffset.y <= 4)}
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
                      <Text style={st.cuerpo}>{r}</Text>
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
                <Text style={st.mono}>{hayTexto ? `${nota.minutos} min de lectura` : 'Sin texto completo'}</Text>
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
                  <Pressable onPress={onLetra} style={st.aa} accessibilityLabel="Cambiar tamaño de letra">
                    <Text style={{ color: color.tinta, fontFamily: fuente.cuerpoMedio, fontSize: letraGrande ? 13 : 16 }}>Aa</Text>
                  </Pressable>
                </View>
              </View>
              {voz.aviso ? <Text style={[st.mono, { marginBottom: 12, color: color.blush }]}>{voz.aviso}</Text> : null}
              {voz.estado !== 'quieto' && (
                <Text style={[st.mono, { marginBottom: 12, color: color.blush }]}>
                  {voz.estado === 'cargando' ? (voz.progreso > 0 && voz.progreso < 1 ? `BAJANDO LA VOZ · ${Math.round(voz.progreso * 100)}%` : 'PREPARANDO LA VOZ…') : voz.estado === 'pausa' ? 'EN PAUSA' : voz.actual <= 0 ? 'ESCUCHANDO EL TÍTULO' : hayTexto ? `ESCUCHANDO · PÁRRAFO ${voz.actual} DE ${nota.texto.length}` : 'ESCUCHANDO EL RESUMEN'}
                </Text>
              )}
              {hayTexto ? (
                nota.texto.map((p, i) => (
                  <Text
                    key={i}
                    onLayout={(e) => (yParrafos.current[i] = e.nativeEvent.layout.y)}
                    style={[st.lectura, { fontSize: tamLetra, lineHeight: tamLetra * 1.62 }, voz.estado !== 'quieto' && voz.actual !== i + 1 && { opacity: 0.45 }]}>
                    {i === 0 ? <Text style={{ color: color.blush, fontSize: tamLetra * 1.5 }}>{p.slice(0, 1)}</Text> : null}
                    {i === 0 ? p.slice(1) : p}
                  </Text>
                ))
              ) : (
                <Vidrio>
                  <Text style={[st.cuerpo, { padding: 20 }]}>
                    Esta nota es larga o está detrás de un muro de pago, así que no la traje entera. El resumen está en la primera pestaña, y podés abrir la original sin salir de Nenúfar.
                  </Text>
                </Vidrio>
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

          {siguiente && (
            <Pressable onPress={onSiguiente} style={st.siguiente} accessibilityLabel={`Siguiente nota: ${siguiente.titulo}`}>
              <Vidrio radio={24}>
                <View style={{ padding: 18, gap: 6 }}>
                  <Text style={st.mono}>SIGUIENTE · O DESLIZÁ A LA IZQUIERDA</Text>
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
  siguiente: { marginHorizontal: 20, marginTop: 34 },
  sigTit: { fontFamily: fuente.titulo, fontSize: 19, lineHeight: 23, color: color.tinta },
  posicion: { alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(14,14,13,0.45)' },
  barra: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', justifyContent: 'space-between' },
  redondo: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: color.borde },
});
