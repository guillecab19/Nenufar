import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import MaskedViewBase from '@react-native-masked-view/masked-view';

// Sus tipos todavía no siguen a React 19; la API es la misma
const MaskedView = MaskedViewBase as unknown as React.ComponentType<React.ComponentProps<typeof View> & { maskElement: React.ReactElement }>;
import React from 'react';
import * as Haptics from 'expo-haptics';
import { Platform, Pressable, StyleSheet, Text, View, ViewStyle, StyleProp } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { Nota } from './datos';
import { color, FOTO_TEMA, fuente, TREBOL } from './tema';

// Iconos de línea, mismo trazo que el prototipo
type IconoProps = { nombre: string; tam?: number; col?: string; lleno?: boolean };
export function Icono({ nombre, tam = 20, col = color.tinta, lleno }: IconoProps) {
  const p = { stroke: col, strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  const formas: Record<string, React.ReactNode> = {
    tarjetas: <Rect x={4} y={4} width={16} height={16} rx={4} {...p} />,
    lista: (
      <>
        <Path d="M9 6h11M9 12h11M9 18h11" {...p} />
        <Circle cx={4.5} cy={6} r={1} {...p} />
        <Circle cx={4.5} cy={12} r={1} {...p} />
        <Circle cx={4.5} cy={18} r={1} {...p} />
      </>
    ),
    hoy: <Path d="M12 4c2.5 0 3.8 1.8 3.8 3.8 2 0 4.2 1.3 4.2 4.2s-2.2 4.2-4.2 4.2c0 2-1.3 3.8-3.8 3.8s-3.8-1.8-3.8-3.8C6.2 16.2 4 15 4 12s2.2-4.2 4.2-4.2C8.2 5.8 9.5 4 12 4z" {...p} />,
    guardar: <Path d="M7 4h10v16l-5-3.5L7 20z" {...p} fill={lleno ? col : 'none'} />,
    ajustes: (
      <>
        <Path d="M5 7h14M5 17h14" {...p} />
        <Circle cx={9} cy={7} r={2} {...p} fill={color.fondo} />
        <Circle cx={15} cy={17} r={2} {...p} fill={color.fondo} />
      </>
    ),
    actualizar: <Path d="M19 8a7.5 7.5 0 1 0 .9 5M19 4v4h-4" {...p} />,
    atras: <Path d="M15 5l-7 7 7 7" {...p} />,
    compartir: <Path d="M12 15V4M8 8l4-4 4 4M6 12v7h12v-7" {...p} />,
    afuera: <Path d="M14 5h5v5M19 5l-8 8M17 14v5H5V7h5" {...p} />,
    escuchar: <Path d="M4 10v4h3l5 4V6L7 10zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" {...p} />,
    pausa: <Path d="M9 6v12M15 6v12" {...p} />,
    play: <Path d="M8 5.5v13l10-6.5z" {...p} />,
    cerrar: <Path d="M7 7l10 10M17 7L7 17" {...p} />,
    buscar: (
      <>
        <Circle cx={10.5} cy={10.5} r={6} {...p} />
        <Path d="M15 15l5 5" {...p} />
      </>
    ),
    libro: <Path d="M12 6.5C10 5 7.5 4.5 4 4.8v13c3.5-.3 6 .2 8 1.7 2-1.5 4.5-2 8-1.7v-13c-3.5-.3-6 .2-8 1.7zM12 6.5v13" {...p} />,
    adelante: <Path d="M9 5l7 7-7 7" {...p} />,
    retroceder: <Path d="M11.5 7l-5 5 5 5M18 7l-5 5 5 5" {...p} />,
    avanzar: <Path d="M12.5 7l5 5-5 5M6 7l5 5-5 5" {...p} />,
    detener: <Rect x={7} y={7} width={10} height={10} rx={2} {...p} />,
    check: <Path d="M5 12.5l4.5 4.5L19 7.5" {...p} />,
  };
  return (
    <View style={{ width: tam, height: tam }}>
      <Svg width={tam} height={tam} viewBox="0 0 24 24">
        {formas[nombre]}
      </Svg>
    </View>
  );
}

export function Marca({ tam = 22 }: { tam?: number }) {
  return (
    <Svg width={tam} height={tam} viewBox="0 0 100 100">
      <Path d={TREBOL} fill={color.blush} />
      <Circle cx={50} cy={50} r={10} fill={color.salvia} />
    </Svg>
  );
}

export const fotoDe = (n: Nota) => (n.imagen ? { uri: n.imagen } : FOTO_TEMA[n.tema] ?? FOTO_TEMA.ia);

// Vibración suave al tocar (en la web no hay)
export function vibrar() {
  if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
}

// Foto recortada con forma de trébol. En la web la máscara no existe: queda redondeada.
export function FotoTrebol({ nota, tam = 76 }: { nota: Nota; tam?: number }) {
  const foto = useFoto(nota);
  if (Platform.OS === 'web') {
    return <Image source={foto.src} onError={foto.onError} style={{ width: tam, height: tam, borderRadius: tam * 0.4, backgroundColor: '#2a2b27' }} contentFit="cover" />;
  }
  return (
    <MaskedView
      style={{ width: tam, height: tam }}
      maskElement={
        <Svg width={tam} height={tam} viewBox="0 0 100 100">
          <Path d={TREBOL} fill="#000" />
        </Svg>
      }
    >
      <Image source={foto.src} onError={foto.onError} style={{ width: tam, height: tam, backgroundColor: '#2a2b27' }} contentFit="cover" />
    </MaskedView>
  );
}

// Panel de vidrio
export function Vidrio({ style, children, intensidad = 30, radio = 24 }: { style?: StyleProp<ViewStyle>; children?: React.ReactNode; intensidad?: number; radio?: number }) {
  return (
    <View style={[{ borderRadius: radio, overflow: 'hidden', borderWidth: 1, borderColor: color.borde }, style]}>
      <BlurView intensity={intensidad} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: color.vidrio }]} />
      {children}
    </View>
  );
}

// Foto a sangre con el pie desenfocado y degradado
// Si la foto de la nota no carga, se usa la del tema
export function useFoto(nota: Nota) {
  const [fallo, setFallo] = React.useState(false);
  const src = fallo ? FOTO_TEMA[nota.tema] ?? FOTO_TEMA.ia : fotoDe(nota);
  return { src, onError: () => setFallo(true) };
}

// Pie desenfocado: una copia borrosa de la foto que aparece de a poco (máscara en degradé)
export function FotoConPie({ nota, alto, radio, children }: { nota: Nota; alto: number; radio: number; children: React.ReactNode }) {
  const foto = useFoto(nota);
  return (
    <View style={{ height: alto, borderRadius: radio, overflow: 'hidden', backgroundColor: '#22231f' }}>
      <Image source={foto.src} onError={foto.onError} style={StyleSheet.absoluteFill} contentFit="cover" transition={300} />
      <MaskedView
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        maskElement={<LinearGradient colors={['transparent', 'transparent', '#000']} locations={[0, 0.42, 0.72]} style={StyleSheet.absoluteFill} />}
      >
        <Image source={foto.src} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={24} />
      </MaskedView>
      <LinearGradient
        colors={['rgba(10,10,10,0)', 'rgba(10,10,10,0.2)', 'rgba(10,10,10,0.6)']}
        locations={[0.4, 0.7, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      {children}
    </View>
  );
}

export function Etiqueta({ texto, punto }: { texto: string; punto: string }) {
  return (
    <Vidrio radio={999} intensidad={24} style={styles.etiqueta}>
      <View style={styles.etiquetaFila}>
        <View style={[styles.punto, { backgroundColor: punto }]} />
        <Text style={styles.etiquetaTxt}>{texto}</Text>
      </View>
    </Vidrio>
  );
}

export function Boton({ texto, onPress, claro, icono }: { texto: string; onPress: () => void; claro?: boolean; icono?: string }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.boton, claro ? styles.botonClaro : styles.botonVidrio, pressed && { opacity: 0.75 }]}>
      {icono ? <Icono nombre={icono} tam={18} col={claro ? color.oscuro : color.tinta} /> : null}
      <Text style={[styles.botonTxt, { color: claro ? color.oscuro : color.tinta }]}>{texto}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  etiqueta: { position: 'absolute', top: 14, left: 14 },
  etiquetaFila: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6 },
  punto: { width: 7, height: 7, borderRadius: 4 },
  etiquetaTxt: { color: color.tinta, fontFamily: fuente.cuerpoMedio, fontSize: 13 },
  boton: { height: 52, paddingHorizontal: 26, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  botonClaro: { backgroundColor: '#fff' },
  botonVidrio: { backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: color.borde },
  botonTxt: { fontFamily: fuente.cuerpoFuerte, fontSize: 15 },
});
