// Sistema visual de Nenúfar: los mismos valores que design/README.md
export const color = {
  fondo: '#121311',
  tinta: '#f3f2ee',
  mute: 'rgba(243,242,238,0.62)',
  vidrio: 'rgba(255,255,255,0.10)',
  borde: 'rgba(255,255,255,0.16)',
  blush: '#e9c9c6',
  salvia: '#8f9b6e',
  lectura: '#f1ece6',
  oscuro: '#151513',
};

export const fuente = {
  titulo: 'InterTight_600SemiBold',
  tituloFuerte: 'InterTight_700Bold',
  cuerpo: 'Inter_400Regular',
  cuerpoMedio: 'Inter_500Medium',
  cuerpoFuerte: 'Inter_600SemiBold',
  lectura: 'Newsreader_400Regular',
  mono: 'JetBrainsMono_400Regular',
};

// Forma de trébol / nenúfar que se usa como máscara
export const TREBOL =
  'M50 6c13 0 20 9 20 20 11 0 24 7 24 24s-13 24-24 24c0 11-7 20-20 20S30 85 30 74C19 74 6 67 6 50s13-24 24-24C30 15 37 6 50 6z';

export type TemaId = 'ia' | 'tec' | 'dis' | 'mkt' | 'neg' | 'cine' | 'psi' | 'gen' | 'nue';

export const TEMAS: { id: TemaId; nombre: string; color: string }[] = [
  { id: 'ia', nombre: 'IA', color: '#b9c7e8' },
  { id: 'tec', nombre: 'Tecnología', color: '#a9d1d0' },
  { id: 'dis', nombre: 'Diseño y video', color: '#e9c9c6' },
  { id: 'mkt', nombre: 'Marketing, SEO y redes', color: '#f0d39a' },
  { id: 'neg', nombre: 'Negocios y estrategia', color: '#c8d3a4' },
  { id: 'cine', nombre: 'Cine y series', color: '#d9b7e0' },
  { id: 'psi', nombre: 'Psicología y vínculos', color: '#f2b8a8' },
  { id: 'gen', nombre: 'Masculinidades y diversidad', color: '#c9bdf0' },
  { id: 'nue', nombre: 'Nuevas formas', color: '#8f9b6e' },
];

export const temaDe = (id: string) => TEMAS.find((t) => t.id === id) ?? TEMAS[0];

// Foto de respaldo para notas sin imagen
export const FOTO_TEMA: Record<string, number> = {
  ia: require('../assets/temas/ia.jpg'),
  tec: require('../assets/temas/ia.jpg'),
  dis: require('../assets/temas/dis.jpg'),
  mkt: require('../assets/temas/mkt.jpg'),
  neg: require('../assets/temas/neg.jpg'),
  cine: require('../assets/temas/cine.jpg'),
  psi: require('../assets/temas/psi.jpg'),
  gen: require('../assets/temas/gen.jpg'),
  nue: require('../assets/temas/nue.jpg'),
};
