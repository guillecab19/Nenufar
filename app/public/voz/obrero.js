// Corre la voz en segundo plano (Web Worker), para que armar el audio no trabe la pantalla.
import * as motor from './motor.js';

self.onmessage = async (e) => {
  const { id, que, args } = e.data;
  try {
    if (que === 'preparar') {
      await motor.preparar(args[0], (p) => self.postMessage({ id, progreso: p }));
      self.postMessage({ id, ok: true });
    } else if (que === 'pcm') {
      const { pcm, frecuencia } = await motor.sintetizarPcm(args[0]);
      self.postMessage({ id, ok: true, pcm, frecuencia }, [pcm.buffer]);
    } else throw new Error('pedido desconocido');
  } catch (err) {
    self.postMessage({ id, error: (err && err.message) || String(err) });
  }
};
