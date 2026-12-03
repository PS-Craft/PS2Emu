// Automatische Anpassung der Render-Auflösung: sinkt die Bildrate dauerhaft, wird die Auflösung stufenweise gesenkt.
export const AUTO = { lowFps: 25, needSeconds: 10, graceSeconds: 20 };

export function createAutoRes(opts = {}){
  const c = { ...AUTO, ...opts };
  let low = 0, seconds = 0, off = false;
  return {
    /** Wird sekündlich aufgerufen. Gibt die neue Auflösung zurück oder null (keine Änderung). */
    tick(fps, res){
      seconds++;
      if(off || res <= 1 || seconds <= c.graceSeconds) return null;
      if(fps > 0 && fps < c.lowFps) low++; else if(fps >= c.lowFps) low = 0;
      if(low >= c.needSeconds){ low = 0; return res >= 3 ? 2 : res - 1; }
      return null;
    },
    /** Nach manueller Wahl der Person nicht mehr eingreifen. */
    disable(){ off = true; },
    reset(){ low = 0; seconds = 0; },
  };
}
