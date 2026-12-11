import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { InterTight_600SemiBold, InterTight_700Bold } from '@expo-google-fonts/inter-tight';
import { JetBrainsMono_400Regular } from '@expo-google-fonts/jetbrains-mono';
import { Newsreader_400Regular } from '@expo-google-fonts/newsreader';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';
import {
  Edicion,
  edicionGuardada,
  escribirGuardados,
  escribirPrefs,
  ErrorEdicion,
  fechaLarga,
  guardarToken,
  hace,
  leerGuardados,
  leerPrefs,
  leerToken,
  muestra,
  Nota,
  Prefs,
  prefsBase,
  proximaEdicion,
  REPO,
  traerEdicion,
  esDelDia,
} from './src/datos';
import { medirVelocidad } from './src/audiolibro';
import { Detalle } from './src/Detalle';
import { Biblioteca, Destino, FrasesGuardadas } from './src/Libros';
import { hayVoz, listarVoces, probarVoz, VELOCIDADES, VozInfo } from './src/voz';
import { cargarMotor, hayPiper, motivo, PREFIJO, VOCES_PIPER } from './src/piper';
import { vibrar, Boton, Etiqueta, FotoConPie, FotoTrebol, Icono, Marca, Vidrio } from './src/piezas';
import { color, fuente, TEMAS, temaDe } from './src/tema';

type Seccion = 'hoy' | 'guardados' | 'libros' | 'ajustes';
const ANCHO = Math.min(Dimensions.get('window').width, 520);

export default function App() {
  const [listo] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    InterTight_600SemiBold,
    InterTight_700Bold,
    JetBrainsMono_400Regular,
    Newsreader_400Regular,
  });
  if (!listo) return <View style={{ flex: 1, backgroundColor: color.fondo }} />;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Nenufar />
    </SafeAreaProvider>
  );
}

function Nenufar() {
  const ins = useSafeAreaInsets();
  const [seccion, setSeccion] = useState<Seccion>('hoy');
  const [abrirLibro, setAbrirLibro] = useState<Destino | null>(null);
  const libroAbierto = useCallback(() => setAbrirLibro(null), []);
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [esMuestra, setEsMuestra] = useState(false);
  const [aviso, setAviso] = useState('');
  const [cargando, setCargando] = useState(false);
  const [token, setToken] = useState('');
  const [guardados, setGuardados] = useState<Nota[]>([]);
  const [prefs, setPrefs] = useState<Prefs>(prefsBase);
  const [lector, setLector] = useState<{ notas: Nota[]; indice: number } | null>(null);
  const [tema, setTema] = useState<string>('todo');

  const actualizar = useCallback(async (tk: string) => {
    setCargando(true);
    try {
      const ed = await traerEdicion(tk);
      setEdicion(ed);
      setEsMuestra(false);
      setAviso('');
    } catch (e) {
      setAviso(e instanceof ErrorEdicion ? e.message : 'No pude traer la edición.');
    } finally {
      setCargando(false);
    }
  }, []);

  // Al abrir: muestra lo último guardado al instante y después busca lo nuevo
  useEffect(() => {
    (async () => {
      const [tk, ed, g, p] = await Promise.all([leerToken(), edicionGuardada(), leerGuardados(), leerPrefs()]);
      setToken(tk);
      setGuardados(g);
      setPrefs(p);
      if (ed) setEdicion(ed);
      else {
        setEdicion(muestra);
        setEsMuestra(true);
      }
      if (tk) actualizar(tk);
      else setAviso('Estás viendo una edición de muestra. Cargá tu token en Ajustes para recibir las nuevas.');
    })();
  }, [actualizar]);

  const cambiarPrefs = useCallback((cambio: Partial<Prefs> | ((p: Prefs) => Partial<Prefs>)) => {
    setPrefs((antes) => {
      const nuevo = { ...antes, ...(typeof cambio === 'function' ? cambio(antes) : cambio) };
      escribirPrefs(nuevo);
      return nuevo;
    });
  }, []);

  // Abre una nota dentro de la lista que se estaba viendo, para poder pasar a la siguiente
  const abrir = (n: Nota, lista: Nota[]) => {
    const i = lista.findIndex((x) => x.id === n.id);
    setLector(i >= 0 ? { notas: lista, indice: i } : { notas: [n], indice: 0 });
  };

  // Marca (o desmarca) una nota como leída
  const ponerLeida = useCallback(
    (id: string, valor: boolean) =>
      cambiarPrefs((p) => {
        const ya = p.leidas.includes(id);
        if (ya === valor) return {};
        return { leidas: valor ? [id, ...p.leidas].slice(0, 600) : p.leidas.filter((x) => x !== id) };
      }),
    [cambiarPrefs],
  );

  // Aviso abajo con "Deshacer", para lo que se marca desde la lista
  const [toast, setToast] = useState<{ texto: string; deshacer: () => void; n: number } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const alternarLeida = useCallback(
    (id: string) => {
      vibrar();
      const era = prefs.leidas.includes(id);
      ponerLeida(id, !era);
      setToast({ texto: era ? 'Volvió a sin leer' : 'Marcada como leída', deshacer: () => ponerLeida(id, era), n: Date.now() });
    },
    [prefs.leidas, ponerLeida],
  );

  const alternarGuardado = (n: Nota) => {
    const ya = guardados.some((g) => g.id === n.id);
    const nuevo = ya ? guardados.filter((g) => g.id !== n.id) : [n, ...guardados];
    setGuardados(nuevo);
    escribirGuardados(nuevo);
  };

  return (
    <View style={st.raiz}>
      <Puntos />
      {seccion === 'hoy' && edicion && (
        <Hoy
          edicion={edicion}
          esMuestra={esMuestra}
          aviso={aviso}
          cargando={cargando}
          prefs={prefs}
          tema={tema}
          onTema={setTema}
          onVista={(v) => cambiarPrefs({ vista: v })}
          onAbrir={abrir}
          onLeida={alternarLeida}
          onActualizar={() => actualizar(token)}
        />
      )}
      {seccion === 'guardados' && (
        <Guardados
          notas={guardados}
          vista={prefs.vista}
          leidas={prefs.leidas}
          onAbrir={abrir}
          onLeida={alternarLeida}
          onAbrirLibro={(d) => {
            setAbrirLibro(d);
            setSeccion('libros');
          }}
        />
      )}
      {seccion === 'libros' && (
        <Biblioteca
          letra={prefs.letra}
          modo={prefs.modoLibro}
          vozId={prefs.voz}
          velocidad={prefs.velocidad}
          abrirEn={abrirLibro}
          onAbierto={libroAbierto}
          onLetra={() => cambiarPrefs({ letra: (prefs.letra + 1) % 3 })}
          onModo={(m) => cambiarPrefs({ modoLibro: m })}
        />
      )}
      {seccion === 'ajustes' && (
        <Ajustes
          token={token}
          vozId={prefs.voz}
          velocidad={prefs.velocidad}
          onVoz={(v) => cambiarPrefs({ voz: v })}
          onVelocidad={(v) => cambiarPrefs({ velocidad: v })}
          generado={esMuestra ? '' : edicion?.generado ?? ''}
          onToken={async (t) => {
            await guardarToken(t);
            setToken(t.trim());
            if (t.trim()) {
              await actualizar(t.trim());
              setSeccion('hoy');
            }
          }}
        />
      )}

      <Barra seccion={seccion} onCambiar={setSeccion} abajo={ins.bottom} />
      {toast && !lector && <Toast key={toast.n} texto={toast.texto} abajo={Math.max(14, ins.bottom) + 78} onDeshacer={() => (toast.deshacer(), setToast(null))} />}

      {lector && (
        <Detalle
          notas={lector.notas}
          indice={lector.indice}
          onIndice={(i) => setLector((l) => (l ? { ...l, indice: Math.max(0, Math.min(l.notas.length - 1, i)) } : l))}
          esGuardada={(id) => guardados.some((g) => g.id === id)}
          esLeida={(id) => prefs.leidas.includes(id)}
          letra={prefs.letra}
          vozId={prefs.voz}
          velocidad={prefs.velocidad}
          onCerrar={() => setLector(null)}
          onGuardar={alternarGuardado}
          onLetra={() => cambiarPrefs((p) => ({ letra: (p.letra + 1) % 3 }))}
          onLeida={ponerLeida}
        />
      )}
    </View>
  );
}

// ——— Hoy ———

type HoyProps = {
  edicion: Edicion;
  esMuestra: boolean;
  aviso: string;
  cargando: boolean;
  prefs: Prefs;
  tema: string;
  onTema: (t: string) => void;
  onVista: (v: Prefs['vista']) => void;
  onAbrir: (n: Nota, lista: Nota[]) => void;
  onLeida: (id: string) => void;
  onActualizar: () => void;
};

const LEIDAS = 'leidas';
// Para buscar sin importar tildes ni mayúsculas
const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function Hoy({ edicion, esMuestra, aviso, cargando, prefs, tema, onTema, onVista, onAbrir, onLeida, onActualizar }: HoyProps) {
  const ins = useSafeAreaInsets();
  const lista = useRef<FlatList<Nota>>(null);
  const [verMas, setVerMas] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [consulta, setConsulta] = useState('');
  const notas = edicion.notas;
  const leida = (n: Nota) => prefs.leidas.includes(n.id);
  const delDia = (n: Nota) => esDelDia(n, edicion.generado);
  const temasPresentes = useMemo(() => TEMAS.filter((t) => notas.some((n) => n.tema === t.id)), [notas]);
  const cantLeidas = notas.filter(leida).length;

  // Destacadas: del día, sin leer, con texto completo y foto propia, una por tema
  const destacadas = useMemo(() => {
    const vistos = new Set<string>();
    return notas
      .filter((n) => n.imagen && n.texto.length > 0 && !prefs.leidas.includes(n.id) && esDelDia(n, edicion.generado))
      .filter((n) => (vistos.has(n.tema) ? false : (vistos.add(n.tema), true)))
      .slice(0, 5);
  }, [notas, prefs.leidas, edicion.generado]);

  const q = plano(consulta.trim());
  const enBusqueda = buscando && q.length > 0;
  let visibles: Nota[];
  let anteriores: Nota[] = [];
  if (enBusqueda) {
    visibles = notas.filter((n) => plano([n.titulo, n.fuente, temaDe(n.tema).nombre, ...n.etiquetas, ...n.resumen, ...n.texto].join(' ')).includes(q));
  } else if (tema === LEIDAS) {
    visibles = notas.filter(leida);
  } else {
    const delTema = notas.filter((n) => !leida(n) && (tema === 'todo' ? !destacadas.includes(n) : n.tema === tema));
    visibles = delTema.filter(delDia);
    anteriores = delTema.filter((n) => !delDia(n));
  }
  const mostradas = verMas || enBusqueda ? [...visibles, ...anteriores] : visibles;
  // El orden en que se recorren al deslizar dentro de una nota
  const recorrido = tema === 'todo' && !enBusqueda ? [...destacadas, ...visibles, ...anteriores] : [...visibles, ...anteriores];
  const abrir = (n: Nota) => onAbrir(n, recorrido);

  const sinLeerDia = notas.filter((n) => !leida(n) && delDia(n));
  const minutos = sinLeerDia.reduce((a, n) => a + n.minutos, 0);

  const elegirTema = (id: string) => {
    vibrar();
    onTema(id);
    setVerMas(false);
  };
  const cerrarBusqueda = () => {
    setBuscando(false);
    setConsulta('');
  };

  const cabecera = (
    <View>
      <View style={[st.top, { paddingTop: ins.top + 10 }]}>
        {buscando ? (
          <Vidrio radio={999} style={{ flex: 1 }}>
            <View style={st.buscador}>
              <Icono nombre="buscar" tam={18} col={color.mute} />
              <TextInput
                value={consulta}
                onChangeText={setConsulta}
                placeholder="Buscar en las notas"
                placeholderTextColor={color.mute}
                autoFocus
                autoCorrect={false}
                returnKeyType="search"
                style={st.buscarTxt}
                accessibilityLabel="Buscar en las notas"
              />
              <Pressable onPress={cerrarBusqueda} hitSlop={10} accessibilityLabel="Cerrar la búsqueda">
                <Text style={st.cancelar}>Cancelar</Text>
              </Pressable>
            </View>
          </Vidrio>
        ) : (
          <>
            <View style={st.marca}>
              <Marca />
              <Text style={st.marcaTxt}>Nenúfar</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={() => setBuscando(true)} accessibilityLabel="Buscar" style={st.ic}>
                <Vidrio radio={22} style={StyleSheet.absoluteFill} />
                <Icono nombre="buscar" />
              </Pressable>
              <Vidrio radio={999}>
                <View style={{ flexDirection: 'row', padding: 3 }}>
                  {(['tarjetas', 'lista'] as const).map((v) => (
                    <Pressable key={v} onPress={() => onVista(v)} accessibilityLabel={v === 'tarjetas' ? 'Ver como tarjetas' : 'Ver como lista'} style={[st.seg, prefs.vista === v && st.segOn]}>
                      <Icono nombre={v} col={prefs.vista === v ? color.oscuro : color.mute} />
                    </Pressable>
                  ))}
                </View>
              </Vidrio>
              <Pressable onPress={onActualizar} accessibilityLabel="Actualizar" style={st.ic}>
                <Vidrio radio={22} style={StyleSheet.absoluteFill} />
                {cargando ? <ActivityIndicator color={color.tinta} /> : <Icono nombre="actualizar" />}
              </Pressable>
            </View>
          </>
        )}
      </View>

      {enBusqueda ? (
        <View style={st.sec}>
          <Text style={st.h3}>{visibles.length ? 'Resultados' : 'Sin resultados'}</Text>
          <Text style={st.mono}>{visibles.length} {visibles.length === 1 ? 'nota' : 'notas'}</Text>
        </View>
      ) : buscando ? (
        <Text style={[st.sub, { paddingHorizontal: 20, paddingTop: 18 }]}>Buscá por tema, fuente o cualquier palabra del texto. Busca en todas las notas de la edición, también en las leídas.</Text>
      ) : (
        <>
          <View style={st.hola}>
            <Text style={st.mono}>{fechaLarga().toUpperCase()}</Text>
            <Text style={st.h1}>{saludo()}</Text>
            <Text style={st.sub}>
              {sinLeerDia.length === 0
                ? 'Leíste todo lo del día. Lo próximo llega ' + proximaEdicion() + '.'
                : `${sinLeerDia.length} ${sinLeerDia.length === 1 ? 'nota del día' : 'notas del día'} sin leer · unos ${minutos} min`}
            </Text>
            {!esMuestra && <Text style={[st.mono, { marginTop: 6 }]}>Edición de {hace(edicion.generado)}</Text>}
          </View>

          {aviso ? (
            <Vidrio style={{ marginHorizontal: 20, marginBottom: 14 }} radio={18}>
              <Text style={[st.sub, { padding: 14, marginTop: 0, color: color.tinta }]}>{aviso}</Text>
            </Vidrio>
          ) : null}

          {tema === 'todo' && destacadas.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={ANCHO * 0.78 + 12} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}>
              {destacadas.map((n) => (
                <Pressable key={n.id} onPress={() => abrir(n)} onLongPress={() => onLeida(n.id)} style={{ width: ANCHO * 0.78 }}>
                  <FotoConPie nota={n} alto={ANCHO * 0.78 * 1.3} radio={30}>
                    <Etiqueta texto={temaDe(n.tema).nombre} punto={temaDe(n.tema).color} />
                    <View style={st.heroTx}>
                      <Text style={st.heroTit} numberOfLines={4}>{n.titulo}</Text>
                      <Text style={st.heroMeta}>{n.fuente} · {n.minutos} min</Text>
                    </View>
                  </FotoConPie>
                </Pressable>
              ))}
            </ScrollView>
          )}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips}>
            {[{ id: 'todo', nombre: 'Todo' }, ...temasPresentes].map((t) => (
              <Pressable key={t.id} onPress={() => elegirTema(t.id)} style={[st.chip, tema === t.id && st.chipOn]} accessibilityState={{ selected: tema === t.id }}>
                <Text style={[st.chipTxt, tema === t.id && { color: '#2a1f1e' }]}>{t.nombre}</Text>
              </Pressable>
            ))}
            <View style={st.chipSep} />
            <Pressable onPress={() => elegirTema(LEIDAS)} style={[st.chip, st.chipFila, tema === LEIDAS && st.chipOn]} accessibilityState={{ selected: tema === LEIDAS }}>
              <Icono nombre="check" tam={16} col={tema === LEIDAS ? '#2a1f1e' : color.mute} />
              <Text style={[st.chipTxt, tema === LEIDAS && { color: '#2a1f1e' }]}>Leídas{cantLeidas ? ` · ${cantLeidas}` : ''}</Text>
            </Pressable>
          </ScrollView>

          <View style={st.sec}>
            <Text style={st.h3}>{tema === LEIDAS ? 'Ya leídas' : 'Del día'}</Text>
            <Text style={st.mono}>{tema === LEIDAS ? `${visibles.length} ${visibles.length === 1 ? 'nota' : 'notas'}` : `${visibles.length} sin leer`}</Text>
          </View>
          {tema === LEIDAS && visibles.length > 0 && <Text style={[st.filaMeta, { paddingHorizontal: 20, marginTop: -4, marginBottom: 10 }]}>Se van con la próxima edición. Mantené apretada una nota para devolverla a sin leer.</Text>}
        </>
      )}
    </View>
  );

  // Lo que va al final de la lista
  let pie: React.ReactElement | null = null;
  if (enBusqueda) {
    pie = visibles.length ? null : <Vacio titulo={`No encontré “${consulta.trim()}”`} texto="Probá con otra palabra o con el nombre de una fuente." />;
  } else if (tema === LEIDAS) {
    pie = visibles.length ? null : <Vacio titulo="Todavía no leíste ninguna" texto="Cuando termines una nota, aparece acá." />;
  } else if (anteriores.length && !verMas) {
    pie = (
      <View style={{ alignItems: 'center', marginTop: 22, gap: 8 }}>
        {visibles.length === 0 && <Text style={st.sub}>Leíste todo lo del día.</Text>}
        <Boton texto={`Ver más · ${anteriores.length} ${anteriores.length === 1 ? 'nota anterior' : 'notas anteriores'}`} onPress={() => setVerMas(true)} />
      </View>
    );
  } else if (visibles.length + anteriores.length === 0 && tema === 'todo' && destacadas.length === 0) {
    pie = <Final />;
  } else if (visibles.length + anteriores.length === 0) {
    pie = <Vacio titulo="Nada pendiente en este tema" texto="Ya leíste todo lo de acá." />;
  }

  return (
    <FlatList<Nota>
      ref={lista}
      data={mostradas}
      keyExtractor={(n) => n.id}
      ListHeaderComponent={cabecera}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      renderItem={({ item, index }) => (
        <>
          {verMas && !enBusqueda && index === visibles.length && anteriores.length > 0 && (
            <View style={[st.sec, { marginTop: 18 }]}>
              <Text style={st.h3}>Anteriores</Text>
              <Text style={st.mono}>{anteriores.length} sin leer</Text>
            </View>
          )}
          <Item nota={item} vista={prefs.vista} leida={leida(item)} onAbrir={abrir} onLeida={onLeida} />
        </>
      )}
      ItemSeparatorComponent={() => <View style={{ height: prefs.vista === 'tarjetas' ? 14 : 4 }} />}
      ListFooterComponent={pie ?? undefined}
      contentContainerStyle={{ paddingBottom: ins.bottom + 120 }}
      refreshControl={<RefreshControl refreshing={cargando} onRefresh={onActualizar} tintColor={color.blush} colors={[color.blush]} />}
      showsVerticalScrollIndicator={false}
    />
  );
}

function Toast({ texto, abajo, onDeshacer }: { texto: string; abajo: number; onDeshacer: () => void }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(a, { toValue: 1, useNativeDriver: Platform.OS !== 'web', bounciness: 6 }).start();
  }, [a]);
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[st.toast, { bottom: abajo, opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] }]}
    >
      <Vidrio radio={999} intensidad={40}>
        <View style={st.toastIn}>
          <Icono nombre="check" tam={18} col={color.salvia} />
          <Text style={[st.cuerpoToast, { flex: 1 }]}>{texto}</Text>
          <Pressable onPress={onDeshacer} hitSlop={10} accessibilityLabel="Deshacer">
            <Text style={st.cancelar}>Deshacer</Text>
          </Pressable>
        </View>
      </Vidrio>
    </Animated.View>
  );
}

function Vacio({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <Vidrio style={{ marginHorizontal: 20, marginTop: 10 }} radio={24}>
      <View style={{ alignItems: 'center', padding: 24, gap: 6 }}>
        <Text style={[st.h3, { fontSize: 18, textAlign: 'center' }]}>{titulo}</Text>
        <Text style={[st.sub, { textAlign: 'center', marginTop: 0 }]}>{texto}</Text>
      </View>
    </Vidrio>
  );
}

function saludo() {
  const h = new Date().getHours();
  if (h < 12) return 'Lo que importa hoy, sin apuro';
  if (h < 20) return 'Una pausa para ponerte al día';
  return 'Para cerrar el día con calma';
}

function Item({ nota, vista, leida, onAbrir, onLeida }: { nota: Nota; vista: Prefs['vista']; leida: boolean; onAbrir: (n: Nota) => void; onLeida: (id: string) => void }) {
  const t = temaDe(nota.tema);
  const meta = `${leida ? '✓ Leída · ' : ''}${nota.fuente} · ${hace(nota.publicada)} · ${nota.minutos} min`;
  const etiquetaAcc = `${nota.titulo}. ${leida ? 'Leída' : 'Sin leer'}. Mantené apretado para marcar como ${leida ? 'no leída' : 'leída'}.`;
  if (vista === 'tarjetas') {
    return (
      <Pressable onPress={() => onAbrir(nota)} onLongPress={() => onLeida(nota.id)} accessibilityLabel={etiquetaAcc} style={({ pressed }) => [{ marginHorizontal: 20, opacity: leida ? 0.6 : 1 }, pressed && { transform: [{ scale: 0.985 }] }]}>
        <FotoConPie nota={nota} alto={340} radio={28}>
          <Etiqueta texto={t.nombre} punto={t.color} />
          <View style={st.cardTx}>
            <Text style={st.cardTit} numberOfLines={4}>{nota.titulo}</Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Text style={st.cardMeta}>{meta}</Text>
              {nota.idioma_original !== 'es' && <Text style={st.tr}>traducida</Text>}
            </View>
          </View>
        </FotoConPie>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={() => onAbrir(nota)} onLongPress={() => onLeida(nota.id)} accessibilityLabel={etiquetaAcc} style={({ pressed }) => [st.fila, { opacity: leida ? 0.55 : 1 }, pressed && { backgroundColor: color.vidrio }]}>
      <FotoTrebol nota={nota} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[st.mono, { color: t.color }]}>{t.nombre.toUpperCase()}</Text>
        <Text style={st.filaTit} numberOfLines={3}>{nota.titulo}</Text>
        <Text style={st.filaMeta} numberOfLines={1}>{meta}</Text>
      </View>
    </Pressable>
  );
}

function Final() {
  return (
    <Vidrio style={{ marginHorizontal: 20, marginTop: 26 }} radio={28}>
      <View style={{ alignItems: 'center', padding: 28, gap: 6 }}>
        <View style={st.lirio}>
          <Marca tam={46} />
        </View>
        <Text style={st.h3}>Ya estás al día</Text>
        <Text style={[st.sub, { textAlign: 'center' }]}>Lo próximo llega {proximaEdicion()}. Podés cerrar la app tranquilo.</Text>
      </View>
    </Vidrio>
  );
}

// ——— Guardados ———

function Guardados({ notas, vista, leidas, onAbrir, onLeida, onAbrirLibro }: { notas: Nota[]; vista: Prefs['vista']; leidas: string[]; onAbrir: (n: Nota, lista: Nota[]) => void; onLeida: (id: string) => void; onAbrirLibro: (d: Destino) => void }) {
  const ins = useSafeAreaInsets();
  return (
    <FlatList
      data={notas}
      keyExtractor={(n) => n.id}
      ListHeaderComponent={
        <View>
          <View style={[st.hola, { paddingTop: ins.top + 24 }]}>
            <Text style={st.mono}>GUARDADOS</Text>
            <Text style={st.h1}>Para volver con tiempo</Text>
            <Text style={st.sub}>{notas.length ? `${notas.length} ${notas.length === 1 ? 'nota' : 'notas'}, se leen aunque no haya conexión.` : 'Tocá el marcador en una nota para guardarla acá. Lo que resaltes en tus libros también aparece acá.'}</Text>
          </View>
          <FrasesGuardadas onAbrir={onAbrirLibro} />
          {notas.length > 0 && (
            <View style={[st.hola, { paddingTop: 0, paddingBottom: 12 }]}>
              <Text style={st.h3}>Notas</Text>
            </View>
          )}
        </View>
      }
      renderItem={({ item }) => <Item nota={item} vista={vista} leida={leidas.includes(item.id)} onAbrir={(n) => onAbrir(n, notas)} onLeida={onLeida} />}
      ItemSeparatorComponent={() => <View style={{ height: vista === 'tarjetas' ? 14 : 4 }} />}
      contentContainerStyle={{ paddingBottom: ins.bottom + 120 }}
    />
  );
}

// ——— Ajustes ———

function Ajustes({ token, vozId, velocidad, onVoz, onVelocidad, generado, onToken }: { token: string; vozId: string; velocidad: number; onVoz: (v: string) => void; onVelocidad: (v: number) => void; generado: string; onToken: (t: string) => Promise<void> }) {
  const ins = useSafeAreaInsets();
  const [valor, setValor] = useState(token);
  const [guardando, setGuardando] = useState(false);
  return (
    <ScrollView contentContainerStyle={{ paddingTop: ins.top + 24, paddingBottom: ins.bottom + 120 }} keyboardShouldPersistTaps="handled">
      <View style={st.hola}>
        <Text style={st.mono}>AJUSTES</Text>
        <Text style={st.h1}>Cómo llegan tus notas</Text>
        <Text style={st.sub}>Las ediciones salen solas a las 5:00 y a las 17:00. Tocá actualizar en Hoy para traer la última.</Text>
      </View>

      <Vidrio style={{ marginHorizontal: 20 }}>
        <View style={{ padding: 20, gap: 12 }}>
          <Text style={st.h3}>Token de GitHub</Text>
          <Text style={st.sub}>
            El repo {REPO} es privado. La app lo lee con un token de solo lectura que queda guardado en este celular.
          </Text>
          <TextInput
            value={valor}
            onChangeText={setValor}
            placeholder="github_pat_…"
            placeholderTextColor={color.mute}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            style={st.input}
          />
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <Boton
              claro
              texto={guardando ? 'Guardando…' : 'Guardar y actualizar'}
              onPress={async () => {
                setGuardando(true);
                await onToken(valor);
                setGuardando(false);
              }}
            />
            <Boton texto="Crear token" icono="afuera" onPress={() => WebBrowser.openBrowserAsync('https://github.com/settings/personal-access-tokens/new')} />
          </View>
          <Text style={st.mono}>
            Al crearlo: Repository access → Only select repositories → nenufar. Permissions → Contents → Read-only.
          </Text>
        </View>
      </Vidrio>

      <PanelVoz vozId={vozId} velocidad={velocidad} onVoz={onVoz} onVelocidad={onVelocidad} />

      <Vidrio style={{ marginHorizontal: 20, marginTop: 14 }}>
        <View style={{ padding: 20, gap: 8 }}>
          <Text style={st.h3}>Edición actual</Text>
          <Text style={st.sub}>{generado ? `Generada ${hace(generado)}.` : 'Todavía no se trajo ninguna edición real.'}</Text>
          <Text style={st.sub}>Para pedir una edición nueva fuera de horario, abrí la tarea "Edición Nenúfar" en la app de Claude y tocá Ejecutar ahora.</Text>
        </View>
      </Vidrio>
    </ScrollView>
  );
}

function PanelVoz({ vozId, velocidad, onVoz, onVelocidad }: { vozId: string; velocidad: number; onVoz: (v: string) => void; onVelocidad: (v: number) => void }) {
  const [voces, setVoces] = useState<VozInfo[] | null>(null);
  useEffect(() => {
    listarVoces().then(setVoces);
  }, []);
  if (!hayVoz()) return null;
  const opciones = [{ id: '', nombre: 'Automática', idioma: 'la más cercana a Argentina' }, ...(voces ?? [])];
  return (
    <Vidrio style={{ marginHorizontal: 20, marginTop: 14 }}>
      <View style={{ padding: 20, gap: 10 }}>
        <Text style={st.h3}>Voz para escuchar</Text>
        <Text style={st.sub}>Tocá una voz para elegirla y escucharla. Si no suena nada, revisá que el iPhone no esté en silencio.</Text>
        <Text style={[st.mono, { marginTop: 4 }]}>VELOCIDAD</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {VELOCIDADES.map((v) => {
            const on = Math.abs(v.valor - velocidad) < 0.01;
            return (
              <Pressable
                key={v.valor}
                onPress={() => {
                  onVelocidad(v.valor);
                  Promise.resolve(probarVoz(vozId, v.valor)).catch(() => {});
                }}
                style={[st.chip, on && st.chipOn]}
              >
                <Text style={[st.chipTxt, on && { color: '#2a1f1e' }]}>{v.nombre}</Text>
              </Pressable>
            );
          })}
        </View>
        {hayPiper() && <VocesNaturales vozId={vozId} velocidad={velocidad} onVoz={onVoz} />}
        <Text style={[st.mono, { marginTop: 4 }]}>{hayPiper() ? 'VOCES DEL IPHONE' : 'VOZ'}</Text>
        {voces === null ? (
          <ActivityIndicator color={color.tinta} />
        ) : voces.length === 0 ? (
          <Text style={st.sub}>Este navegador no tiene voces en español instaladas.</Text>
        ) : (
          opciones.map((v) => {
            const on = v.id === vozId;
            return (
              <Pressable
                key={v.id || 'auto'}
                onPress={() => {
                  onVoz(v.id);
                  Promise.resolve(probarVoz(v.id, velocidad)).catch(() => {});
                }}
                style={[st.filaVoz, on && { borderColor: color.blush, backgroundColor: 'rgba(233,201,198,0.12)' }]}
              >
                <Icono nombre="escuchar" tam={18} col={on ? color.blush : color.mute} />
                <View style={{ flex: 1 }}>
                  <Text style={[st.filaTit, { fontSize: 15 }]}>{v.nombre}</Text>
                  <Text style={st.filaMeta}>{v.idioma}</Text>
                </View>
                {on && <Text style={[st.mono, { color: color.blush }]}>ELEGIDA</Text>}
              </Pressable>
            );
          })
        )}
      </View>
    </Vidrio>
  );
}

// Voces naturales (Piper): se bajan una vez y quedan en el teléfono
function VocesNaturales({ vozId, velocidad, onVoz }: { vozId: string; velocidad: number; onVoz: (v: string) => void }) {
  const [bajadas, setBajadas] = useState<Record<string, boolean>>({});
  const [progreso, setProgreso] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  useEffect(() => {
    cargarMotor()
      .then(async (m) => {
        const r: Record<string, boolean> = {};
        for (const v of VOCES_PIPER) r[v.id] = await m.descargada(v.id);
        setBajadas(r);
      })
      .catch(() => {});
  }, []);
  return (
    <>
      <Text style={[st.mono, { marginTop: 4 }]}>VOCES NATURALES</Text>
      <Text style={st.sub}>Suenan menos robóticas. Se bajan una sola vez (mejor con wifi) y después funcionan sin internet.</Text>
      {VOCES_PIPER.map((v) => {
        const id = PREFIJO + v.id;
        const on = id === vozId;
        const p = progreso[v.id];
        const estado = p !== undefined && p < 1 ? `Bajando · ${Math.round(p * 100)}%` : bajadas[v.id] ? 'Lista en el teléfono' : `Toca para bajarla · ${v.mb} MB`;
        return (
          <Pressable
            key={v.id}
            onPress={() => {
              setError('');
              onVoz(id);
              const r = probarVoz(id, velocidad, (x) => setProgreso((o) => ({ ...o, [v.id]: x })));
              if (r)
                r.then(() => {
                  setBajadas((o) => ({ ...o, [v.id]: true }));
                  setProgreso((o) => ({ ...o, [v.id]: 1 }));
                }).catch((e) => {
                  setProgreso((o) => {
                    const n = { ...o };
                    delete n[v.id];
                    return n;
                  });
                  setError(`${motivo(e)}. Probá de nuevo con wifi.`);
                });
            }}
            style={[st.filaVoz, on && { borderColor: color.blush, backgroundColor: 'rgba(233,201,198,0.12)' }]}
          >
            <Icono nombre="escuchar" tam={18} col={on ? color.blush : color.mute} />
            <View style={{ flex: 1 }}>
              <Text style={[st.filaTit, { fontSize: 15 }]}>{v.nombre}</Text>
              <Text style={st.filaMeta}>{v.detalle} · {estado}</Text>
            </View>
            {on && <Text style={[st.mono, { color: color.blush }]}>ELEGIDA</Text>}
          </Pressable>
        );
      })}
      {error ? <Text style={[st.sub, { color: color.blush }]}>{error}</Text> : null}
      {vozId.startsWith(PREFIJO) && <PruebaVelocidad vozId={vozId} />}
    </>
  );
}

// Mide si el teléfono arma la voz natural más rápido de lo que se escucha (para los audiolibros)
function PruebaVelocidad({ vozId }: { vozId: string }) {
  const [estado, setEstado] = useState<'nada' | 'midiendo' | 'listo' | 'error'>('nada');
  const [texto, setTexto] = useState('');
  const probar = async () => {
    setEstado('midiendo');
    setTexto('Preparando la voz…');
    try {
      const r = await medirVelocidad(vozId, (p) => setTexto(p > 0 && p < 1 ? `Bajando la voz · ${Math.round(p * 100)}%` : 'Preparando la voz…'));
      const veces = 1 / Math.max(r, 0.01);
      setTexto(
        r < 0.6
          ? `Tu teléfono arma la voz ${veces.toFixed(1).replace('.', ',')} veces más rápido de lo que se escucha. Los audiolibros van a sonar sin cortes.`
          : r < 1
            ? `Tu teléfono arma la voz apenas más rápido de lo que se escucha. Va a andar; si notás una pausa al empezar un capítulo, esperá unos segundos.`
            : `Tu teléfono tarda ${r.toFixed(1).replace('.', ',')} segundos en armar cada segundo de voz: más lento que la lectura. Al escuchar un libro puede haber pausas mientras arma el audio. Si te pasa seguido, hay otra forma de prepararlo (en GitHub, gratis).`,
      );
      setEstado('listo');
    } catch (e) {
      setTexto(`No pude medirlo: ${motivo(e)}.`);
      setEstado('error');
    }
  };
  return (
    <View style={{ gap: 8, marginTop: 6 }}>
      <Text style={st.mono}>AUDIOLIBROS</Text>
      <Text style={st.sub}>Con una voz natural, los libros se escuchan como audiolibro: el audio se arma por adelantado en el teléfono y suena continuo. Probá si tu teléfono es lo bastante rápido.</Text>
      <Pressable onPress={probar} disabled={estado === 'midiendo'} style={[st.chip, { alignSelf: 'flex-start' }]} accessibilityLabel="Probar la velocidad del teléfono">
        <Text style={st.chipTxt}>{estado === 'midiendo' ? 'Midiendo…' : 'Probar la velocidad del teléfono'}</Text>
      </Pressable>
      {texto ? <Text style={[st.sub, estado === 'listo' || estado === 'error' ? { color: color.tinta } : null]}>{texto}</Text> : null}
    </View>
  );
}

// ——— Barra inferior y fondo ———

function Barra({ seccion, onCambiar, abajo }: { seccion: Seccion; onCambiar: (s: Seccion) => void; abajo: number }) {
  const items: { id: Seccion; nombre: string; icono: string }[] = [
    { id: 'hoy', nombre: 'Hoy', icono: 'hoy' },
    { id: 'guardados', nombre: 'Guardados', icono: 'guardar' },
    { id: 'libros', nombre: 'Libros', icono: 'libro' },
    { id: 'ajustes', nombre: 'Ajustes', icono: 'ajustes' },
  ];
  return (
    <Vidrio radio={999} intensidad={40} style={[st.nav, { bottom: Math.max(14, abajo) }]}>
      <View style={{ flexDirection: 'row', padding: 6, backgroundColor: 'rgba(30,31,28,0.45)' }}>
        {items.map((i) => {
          const on = seccion === i.id;
          return (
            <Pressable key={i.id} onPress={() => onCambiar(i.id)} style={[st.navBtn, on && { backgroundColor: 'rgba(255,255,255,0.12)' }]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Icono nombre={i.icono} col={on ? color.tinta : color.mute} />
              <Text style={[st.navTxt, on && { color: color.tinta }]}>{i.nombre}</Text>
            </Pressable>
          );
        })}
      </View>
    </Vidrio>
  );
}

// Fondo punteado, como agua quieta
function Puntos() {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id="p" width={14} height={14} patternUnits="userSpaceOnUse">
          <Circle cx={7} cy={7} r={0.9} fill="rgba(255,255,255,0.07)" />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#p)" />
    </Svg>
  );
}

const st = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: color.fondo },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 6 },
  marca: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  marcaTxt: { fontFamily: fuente.titulo, fontSize: 17, color: color.tinta },
  seg: { height: 38, paddingHorizontal: 12, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: 'rgba(255,255,255,0.9)' },
  ic: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  hola: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 18 },
  mono: { fontFamily: fuente.mono, fontSize: 12, color: color.mute, letterSpacing: 0.4 },
  h1: { fontFamily: fuente.titulo, fontSize: 34, lineHeight: 37, color: color.tinta, marginTop: 6, letterSpacing: -0.7 },
  h3: { fontFamily: fuente.titulo, fontSize: 21, color: color.tinta, letterSpacing: -0.4 },
  sub: { fontFamily: fuente.cuerpo, fontSize: 15, lineHeight: 21, color: color.mute, marginTop: 6 },
  heroTx: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 20, alignItems: 'center', gap: 8 },
  heroTit: { fontFamily: fuente.titulo, fontSize: 25, lineHeight: 28, color: color.tinta, textAlign: 'center', letterSpacing: -0.5, textShadowColor: 'rgba(0,0,0,0.3)', textShadowRadius: 12 },
  heroMeta: { fontFamily: fuente.cuerpo, fontSize: 14, color: 'rgba(243,242,238,0.9)' },
  chips: { gap: 8, paddingHorizontal: 20, paddingTop: 22, paddingBottom: 8 },
  chip: { height: 40, paddingHorizontal: 16, borderRadius: 999, justifyContent: 'center', borderWidth: 1, borderColor: color.borde, backgroundColor: color.vidrio },
  chipOn: { backgroundColor: color.blush, borderColor: color.blush },
  chipTxt: { fontFamily: fuente.cuerpo, fontSize: 14, color: color.mute },
  buscador: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, paddingHorizontal: 16 },
  buscarTxt: { flex: 1, minWidth: 0, width: 10, height: 46, color: color.tinta, fontFamily: fuente.cuerpo, fontSize: 16, outlineStyle: 'none' } as object,
  cancelar: { fontFamily: fuente.cuerpoMedio, fontSize: 15, color: color.blush },
  chipSep: { width: 1, marginVertical: 8, backgroundColor: color.borde },
  chipFila: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  toast: { position: 'absolute', left: 20, right: 20, alignSelf: 'center', maxWidth: 480 },
  toastIn: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, height: 50, backgroundColor: 'rgba(30,31,28,0.6)' },
  cuerpoToast: { fontFamily: fuente.cuerpo, fontSize: 15, color: color.tinta },
  sec: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 10 },
  cardTx: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 16, gap: 6 },
  cardTit: { fontFamily: fuente.titulo, fontSize: 22, lineHeight: 25, color: color.tinta, letterSpacing: -0.4 },
  cardMeta: { fontFamily: fuente.cuerpo, fontSize: 13, color: 'rgba(243,242,238,0.85)' },
  tr: { fontFamily: fuente.cuerpo, fontSize: 12, color: color.tinta, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 1, overflow: 'hidden' },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 10, padding: 10, borderRadius: 22 },
  filaTit: { fontFamily: fuente.titulo, fontSize: 17, lineHeight: 20, color: color.tinta },
  filaMeta: { fontFamily: fuente.cuerpo, fontSize: 13, color: color.mute },
  lirio: { width: 74, height: 74, borderRadius: 22, backgroundColor: '#3a3b37', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  filaVoz: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: color.borde },
  input: { height: 50, borderRadius: 16, borderWidth: 1, borderColor: color.borde, backgroundColor: 'rgba(0,0,0,0.25)', color: color.tinta, paddingHorizontal: 14, fontFamily: fuente.mono, fontSize: 14 },
  nav: { position: 'absolute', alignSelf: 'center', width: Math.min(390, Dimensions.get('window').width - 32) },
  navBtn: { flex: 1, height: 52, borderRadius: 999, alignItems: 'center', justifyContent: 'center', gap: 2 },
  navTxt: { fontFamily: fuente.cuerpo, fontSize: 11, color: color.mute },
});
