import { useId, useState } from 'react';
import { Download, Play } from 'lucide-react';

import Aviso from '../ui/Aviso.jsx';
import Boton from '../ui/Boton.jsx';
import Insignia from '../ui/Insignia.jsx';
import { BASE_API } from './api.js';
import BloqueEjemplo from './BloqueEjemplo.jsx';
import { resolverRef } from './utilidades.js';

const CABECERAS_UTILES = [
  'content-type',
  'cache-control',
  'etag',
  'x-cache',
  'content-disposition',
  'retry-after',
  'location',
];

const LIMITE_VISTA_TEXTO = 4000;

function varianteEstadoHttp(estado) {
  if (estado >= 200 && estado < 300) return 'exito';
  if (estado >= 400) return 'alerta';
  return 'neutro';
}

function nombreArchivoDescarga(contentType, disposicion) {
  const match = disposicion?.match(/filename="?([^";\n]+)"?/i);
  if (match?.[1]) return match[1];
  if (contentType.includes('csv')) return 'respuesta.csv';
  if (contentType.includes('yaml')) return 'respuesta.yaml';
  if (contentType.includes('json')) return 'respuesta.json';
  return 'respuesta.txt';
}

export default function ProbarConsulta({ documento, operacion }) {
  const idBase = useId();
  const [valores, setValores] = useState(() => {
    const inicial = {};
    for (const param of operacion.parametros ?? []) {
      const esquema = param.schema ? resolverRef(documento, param.schema) : null;
      if (param.in === 'path' && esquema?.default !== undefined) {
        inicial[`${param.in}:${param.name}`] = String(esquema.default);
      } else {
        inicial[`${param.in}:${param.name}`] = '';
      }
    }
    return inicial;
  });
  const [erroresCampos, setErroresCampos] = useState({});
  const [enviando, setEnviando] = useState(false);
  const [errorRed, setErrorRed] = useState('');
  const [resultado, setResultado] = useState(null);

  if (operacion.metodo !== 'GET') {
    return (
      <Aviso tipo="soloLectura">
        <p>
          Para no modificar datos reales, las operaciones que cambian datos no se ejecutan desde aquí.
        </p>
      </Aviso>
    );
  }

  function actualizarValor(clave, nuevoValor) {
    setValores((prev) => ({ ...prev, [clave]: nuevoValor }));
    if (erroresCampos[clave]) {
      setErroresCampos((prev) => {
        const copia = { ...prev };
        delete copia[clave];
        return copia;
      });
    }
  }

  async function manejarEnvio(evento) {
    evento.preventDefault();
    setErrorRed('');

    const nuevosErrores = {};
    for (const param of operacion.parametros ?? []) {
      const clave = `${param.in}:${param.name}`;
      const valor = (valores[clave] ?? '').trim();
      if (param.in === 'path' && !valor) {
        nuevosErrores[clave] = 'Este parámetro de ruta es obligatorio.';
      } else if (param.required && !valor) {
        nuevosErrores[clave] = 'Este parámetro es obligatorio.';
      }
    }

    if (Object.keys(nuevosErrores).length > 0) {
      setErroresCampos(nuevosErrores);
      return;
    }

    let rutaFinal = operacion.ruta;
    const consulta = new URLSearchParams();
    const cabecerasPeticion = { Accept: 'application/json, text/csv, application/yaml, text/plain' };

    for (const param of operacion.parametros ?? []) {
      const clave = `${param.in}:${param.name}`;
      const valor = (valores[clave] ?? '').trim();
      if (!valor) continue;

      if (param.in === 'path') {
        rutaFinal = rutaFinal.replace(`{${param.name}}`, encodeURIComponent(valor));
      } else if (param.in === 'query') {
        consulta.set(param.name, valor);
      } else if (param.in === 'header') {
        cabecerasPeticion[param.name] = valor;
      }
    }

    const qs = consulta.toString();
    const url = `${BASE_API}${rutaFinal}${qs ? `?${qs}` : ''}`;

    setEnviando(true);
    const inicio = performance.now();

    try {
      const respuesta = await fetch(url, {
        method: 'GET',
        credentials: 'include',
        headers: cabecerasPeticion,
      });
      const duracionMs = Math.max(1, Math.round(performance.now() - inicio));
      const contentType = (respuesta.headers.get('content-type') ?? '').toLowerCase();

      const cabeceras = [];
      for (const nombre of CABECERAS_UTILES) {
        const val = respuesta.headers.get(nombre);
        if (val) cabeceras.push({ nombre, valor: val });
      }

      const textoCrudo = respuesta.status === 204 ? '' : await respuesta.text();
      let cuerpoFormateado = textoCrudo;
      let esJson = false;

      if (contentType.includes('application/json') && textoCrudo) {
        try {
          cuerpoFormateado = JSON.stringify(JSON.parse(textoCrudo), null, 2);
          esJson = true;
        } catch {
          esJson = false;
        }
      }

      const recortado = !esJson && textoCrudo.length > LIMITE_VISTA_TEXTO;
      const vistaPrevia = recortado
        ? `${textoCrudo.slice(0, LIMITE_VISTA_TEXTO)}\n… (contenido recortado)`
        : cuerpoFormateado;

      setResultado({
        estado: respuesta.status,
        textoEstado: respuesta.statusText,
        duracionMs,
        cabeceras,
        contentType,
        esJson,
        recortado,
        vistaPrevia,
        textoCrudo,
        nombreArchivo: nombreArchivoDescarga(
          contentType,
          respuesta.headers.get('content-disposition'),
        ),
      });
    } catch {
      setErrorRed('No se pudo conectar con el servidor para ejecutar la consulta.');
    } finally {
      setEnviando(false);
    }
  }

  function descargarResultado() {
    if (!resultado) return;
    const blob = new Blob([resultado.textoCrudo], {
      type: resultado.contentType || 'text/plain;charset=utf-8',
    });
    const urlObjeto = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = urlObjeto;
    enlace.download = resultado.nombreArchivo;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    URL.revokeObjectURL(urlObjeto);
  }

  return (
    <section className="space-y-3 rounded-md border border-sand bg-white p-3.5">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
        Probar consulta
      </h4>

      <form onSubmit={manejarEnvio} noValidate className="space-y-3">
        {(operacion.parametros ?? []).length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {operacion.parametros.map((param) => {
              const clave = `${param.in}:${param.name}`;
              const idCampo = `${idBase}-${clave}`;
              const esquema = param.schema ? resolverRef(documento, param.schema) : null;
              const opcionesEnum = Array.isArray(esquema?.enum) ? esquema.enum : null;
              const esObligatorio = param.in === 'path' || Boolean(param.required);
              const errorCampo = erroresCampos[clave];
              const tipoInput =
                esquema?.type === 'integer' || esquema?.type === 'number' ? 'number' : 'text';

              return (
                <div key={clave} className="space-y-1">
                  <label htmlFor={idCampo} className="block text-xs font-semibold text-ink">
                    <span className="font-mono">{param.name}</span>{' '}
                    <span className="font-normal text-muted">({param.in})</span>
                    {esObligatorio && (
                      <span className="ml-1 text-danger" aria-hidden="true">
                        *
                      </span>
                    )}
                  </label>

                  {opcionesEnum ? (
                    <select
                      id={idCampo}
                      value={valores[clave] ?? ''}
                      onChange={(e) => actualizarValor(clave, e.target.value)}
                      aria-required={esObligatorio ? 'true' : undefined}
                      aria-invalid={errorCampo ? 'true' : undefined}
                      className="min-h-11 w-full rounded-md border border-sand bg-white px-3 py-1.5 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink lg:min-h-9"
                    >
                      <option value="">— Seleccionar —</option>
                      {opcionesEnum.map((op) => (
                        <option key={String(op)} value={String(op)}>
                          {String(op)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={idCampo}
                      type={tipoInput}
                      value={valores[clave] ?? ''}
                      onChange={(e) => actualizarValor(clave, e.target.value)}
                      placeholder={
                        esquema?.default !== undefined ? String(esquema.default) : ''
                      }
                      aria-required={esObligatorio ? 'true' : undefined}
                      aria-invalid={errorCampo ? 'true' : undefined}
                      className="min-h-11 w-full rounded-md border border-sand bg-white px-3 py-1.5 font-mono text-xs text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink lg:min-h-9"
                    />
                  )}

                  {errorCampo && (
                    <p role="alert" className="text-xs font-medium text-danger">
                      {errorCampo}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Boton type="submit" variante="primario" tamano="sm" cargando={enviando} icono={Play}>
            Enviar
          </Boton>
        </div>
      </form>

      {errorRed && (
        <Aviso tipo="error">
          <p>{errorRed}</p>
        </Aviso>
      )}

      {resultado && (
        <div className="space-y-3 border-t border-sand pt-3" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Insignia variante={varianteEstadoHttp(resultado.estado)}>
                HTTP {resultado.estado}
                {resultado.textoEstado ? ` ${resultado.textoEstado}` : ''}
              </Insignia>
              <span className="font-mono text-muted">{resultado.duracionMs} ms</span>
            </div>

            {!resultado.esJson && resultado.textoCrudo && (
              <Boton
                variante="secundario"
                tamano="sm"
                icono={Download}
                onClick={descargarResultado}
              >
                Descargar
              </Boton>
            )}
          </div>

          {resultado.cabeceras.length > 0 && (
            <div className="rounded-md border border-sand bg-panel px-3 py-2 text-xs">
              <p className="mb-1 font-semibold text-muted">Cabeceras útiles</p>
              <ul className="space-y-0.5 font-mono">
                {resultado.cabeceras.map((c) => (
                  <li key={c.nombre} className="break-all">
                    <span className="font-semibold text-ink">{c.nombre}:</span>{' '}
                    <span className="text-muted">{c.valor}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {resultado.vistaPrevia ? (
            <BloqueEjemplo
              valor={resultado.vistaPrevia}
              titulo={resultado.esJson ? 'Respuesta JSON' : 'Respuesta'}
            />
          ) : (
            <p className="text-xs text-muted">Sin cuerpo de respuesta.</p>
          )}
        </div>
      )}
    </section>
  );
}
