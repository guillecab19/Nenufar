import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as WebBrowser from 'expo-web-browser';
import React, { useState } from 'react';
import { Dimensions, Modal, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hace, Nota } from './datos';
import { Boton, Icono, useFoto, vibrar, Vidrio } from './piezas';
import { color, fuente, temaDe } from './tema';
import { hayVoz, useVoz } from './voz';

type Props = {
  nota: Nota | null;
  guardada: boolean;
  letraGrande: boolean;
  vozId: string;
  velocidad: number;
  onCerrar: () => void;
  onGuardar: (n: Nota) => void;
  onLetra: () => void;
};

type Pestana = 'resumen' | 'leer' | 'fuentes';

const ALTO = Dimensions.get('window').height;

export function Detalle({ nota, guardada, letraGrande, vozId, velocidad, onCerrar, onGuardar, onLetra }: Props) {
  const [pestana, setPestana] = useState<Pestana>('resumen');
  const ins = useSafeAreaInsets();
  // Lo que se escucha: el título y después el texto completo (o el resumen si no hay texto)
  const paraEscuchar = nota ? [nota.titulo, ...(nota.texto.length ? nota.texto : nota.resumen)] : [];
  const voz = useVoz(paraEscuchar, vozId, velocidad);
  const foto = useFoto(nota ?? ({ tema: 'ia', imagen: '' } as Nota));
  if (!nota) return null;
  const t = temaDe(nota.tema);
  const hayTexto = nota.texto.length > 0;
  const abrirOriginal = () => WebBrowser.openBrowserAsync(nota.url, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET });
  const fuentes = [{ fuente: nota.fuente, url: nota.url, publicada: nota.publicada }, ...nota.grupo];
  const tamLetra = letraGrande ? 22 : 19;

  return (
    <Modal visible animationType="slide" onRequestClose={onCerrar} presentationStyle="fullScreen" statusBarTranslucent>
      <View style={st.raiz}>
        {/* Fondo: la misma foto, muy desenfocada */}
        <Image source={foto.src} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={40} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(14,14,13,0.55)' }]} />

        <ScrollView contentContainerStyle={{ paddingBottom: ins.bottom + 60 }} showsVerticalScrollIndicator={false}>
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
            <View style={{ paddingHorizontal: 22, paddingTop: 8 }}>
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
                  <Text key={i} style={[st.lectura, { fontSize: tamLetra, lineHeight: tamLetra * 1.62 }, voz.estado !== 'quieto' && voz.actual !== i + 1 && { opacity: 0.45 }]}>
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
        </ScrollView>

        {/* Barra superior flotante */}
        <View style={[st.barra, { top: ins.top + 10 }]}>
          <Redondo icono="atras" onPress={onCerrar} etiqueta="Volver" />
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
    </Modal>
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
  barra: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', justifyContent: 'space-between' },
  redondo: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: color.borde },
});
