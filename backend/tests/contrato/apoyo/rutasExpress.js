// Extrae todas las rutas reales registradas en Express 5 (método, ruta OpenAPI y middlewares)
// envolviendo Router.prototype.use y Router.prototype.route antes de importar la aplicación.
import Router from 'router';

const METODOS_HTTP = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'];

let instalado = false;

export function instalarRastreadorRutas() {
  if (instalado) return;
  instalado = true;

  const proto = Router.prototype;
  const useOriginal = proto.use;
  const routeOriginal = proto.route;
  const routeProto = Router.Route.prototype;

  function asegurarRegistro(router) {
    if (!router._registroContrato) {
      router._registroContrato = [];
    }
    return router._registroContrato;
  }

  proto.use = function useConRegistro(...args) {
    let prefijo = '';
    let manejadores = args;

    if (typeof args[0] === 'string' || Array.isArray(args[0])) {
      prefijo = Array.isArray(args[0]) ? args[0][0] : args[0];
      manejadores = args.slice(1);
    }

    const registro = asegurarRegistro(this);
    for (const item of manejadores.flat(Infinity)) {
      if (typeof item !== 'function') continue;
      if (item instanceof Router || Array.isArray(item._registroContrato)) {
        registro.push({ tipo: 'router', prefijo, hijo: item });
      } else {
        registro.push({ tipo: 'middleware', prefijo, fn: item });
      }
    }

    return useOriginal.apply(this, args);
  };

  proto.route = function routeConRegistro(ruta) {
    const rutaObj = routeOriginal.call(this, ruta);
    rutaObj._routerPadre = this;
    rutaObj._ruta = ruta;
    return rutaObj;
  };

  for (const metodo of METODOS_HTTP) {
    const metodoOriginal = routeProto[metodo];
    routeProto[metodo] = function metodoConRegistro(...handlers) {
      if (this._routerPadre && this._ruta !== undefined) {
        const registro = asegurarRegistro(this._routerPadre);
        registro.push({
          tipo: 'ruta',
          metodo: metodo.toUpperCase(),
          ruta: this._ruta,
          middlewares: handlers.flat(Infinity).filter((h) => typeof h === 'function'),
        });
      }
      return metodoOriginal.apply(this, handlers);
    };
  }
}

function normalizarRutaOpenApi(rutaCompleta, quitarPrefijoApi = true) {
  let limpia = rutaCompleta.replace(/\/+/g, '/');
  if (quitarPrefijoApi && limpia.startsWith('/api')) {
    limpia = limpia.slice(4) || '/';
  }
  if (limpia.length > 1 && limpia.endsWith('/')) {
    limpia = limpia.slice(0, -1);
  }
  return limpia.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

function prefijoCoincide(prefijoMiddleware, rutaRelativa) {
  if (!prefijoMiddleware || prefijoMiddleware === '/') return true;
  return rutaRelativa === prefijoMiddleware || rutaRelativa.startsWith(`${prefijoMiddleware}/`);
}

export function extraerRutasDeApp(app, { quitarPrefijoApi = true } = {}) {
  const resultado = [];

  function recorrer(router, prefijoActual, middlewaresHeredados) {
    const entradas = router._registroContrato ?? [];
    const middlewaresActivos = [...middlewaresHeredados];

    for (const entrada of entradas) {
      if (entrada.tipo === 'middleware') {
        middlewaresActivos.push({
          prefijoBase: prefijoActual,
          prefijo: entrada.prefijo,
          fn: entrada.fn,
        });
      } else if (entrada.tipo === 'router') {
        const siguientePrefijo = `${prefijoActual}${entrada.prefijo || ''}`;
        recorrer(entrada.hijo, siguientePrefijo, middlewaresActivos);
      } else if (entrada.tipo === 'ruta') {
        const rutaCompleta = `${prefijoActual}${entrada.ruta === '/' ? '' : entrada.ruta}` || '/';
        const rutaRelativaAlRouter = entrada.ruta;

        const middlewaresAplicados = [
          ...middlewaresActivos
            .filter((m) => {
              if (!m.prefijo || m.prefijo === '/') return true;
              const rutaDesdeBase = rutaCompleta.slice(m.prefijoBase.length) || '/';
              return prefijoCoincide(m.prefijo, rutaDesdeBase || rutaRelativaAlRouter);
            })
            .map((m) => m.fn),
          ...entrada.middlewares,
        ];

        resultado.push({
          metodo: entrada.metodo,
          ruta: normalizarRutaOpenApi(rutaCompleta, quitarPrefijoApi),
          middlewares: middlewaresAplicados,
        });
      }
    }
  }

  recorrer(app.router, '', []);
  return resultado;
}
