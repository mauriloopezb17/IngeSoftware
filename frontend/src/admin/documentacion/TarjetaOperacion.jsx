import { useState } from 'react';
import { ChevronDown, ChevronRight, Link2, Lock, Unlock } from 'lucide-react';

import Insignia from '../ui/Insignia.jsx';
import ArbolEsquema from './ArbolEsquema.jsx';
import BloqueEjemplo from './BloqueEjemplo.jsx';
import MarkdownBasico from './MarkdownBasico.jsx';
import ProbarConsulta from './ProbarConsulta.jsx';
import { formatearTipoEsquema, partirRutaParametros, resolverRef } from './utilidades.js';

const ESTILOS_METODO = {
  GET: 'border-success/30 bg-success-soft text-success',
  POST: 'border-gold/50 bg-gold-soft text-ink',
  PATCH: 'border-ink/20 bg-sand/80 text-ink',
  PUT: 'border-ink/20 bg-sand/80 text-ink',
  DELETE: 'border-danger/30 bg-danger-soft text-danger',
};

const UBICACION_PARAMETRO = {
  path: 'Ruta',
  query: 'Consulta',
  header: 'Cabecera',
  cookie: 'Cookie',
};

function extraerEjemplo(contenido) {
  if (!contenido || typeof contenido !== 'object') return undefined;
  if (contenido.example !== undefined) return contenido.example;
  if (contenido.examples && typeof contenido.examples === 'object') {
    const primero = Object.values(contenido.examples)[0];
    if (primero && typeof primero === 'object' && 'value' in primero) {
      return primero.value;
    }
  }
  return undefined;
}

export default function TarjetaOperacion({
  documento,
  operacion,
  abierta,
  alAlternar,
  children = null,
}) {
  const codigosRespuesta = Object.keys(operacion.responses ?? {});
  const [codigoActivo, setCodigoActivo] = useState(codigosRespuesta[0] ?? '');

  const codigoSeleccionado = codigosRespuesta.includes(codigoActivo)
    ? codigoActivo
    : (codigosRespuesta[0] ?? '');

  const respuestaBruta = codigoSeleccionado ? operacion.responses[codigoSeleccionado] : null;
  const respuestaResuelta = respuestaBruta ? resolverRef(documento, respuestaBruta) : null;

  const segmentosRuta = partirRutaParametros(operacion.ruta);

  function manejarTecladoPestana(evento, indiceActual) {
    if (evento.key !== 'ArrowRight' && evento.key !== 'ArrowLeft') return;
    evento.preventDefault();
    const direccion = evento.key === 'ArrowRight' ? 1 : -1;
    const siguiente = (indiceActual + direccion + codigosRespuesta.length) % codigosRespuesta.length;
    setCodigoActivo(codigosRespuesta[siguiente]);
    const boton = evento.currentTarget.parentElement?.querySelectorAll('[role="tab"]')?.[siguiente];
    boton?.focus();
  }

  return (
    <article
      id={operacion.ancla}
      className="scroll-mt-24 overflow-hidden rounded-lg border border-sand bg-white"
    >
      <div className="flex items-stretch gap-2 p-3 sm:px-4">
        <button
          type="button"
          onClick={alAlternar}
          aria-expanded={abierta}
          aria-controls={`${operacion.ancla}-detalle`}
          className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 rounded-md px-1.5 py-1 text-left transition-colors duration-150 ease-salida hover:bg-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {abierta ? (
            <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden="true" />
          ) : (
            <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
          )}

          <span
            className={`inline-flex min-w-16 items-center justify-center rounded-sm border px-2 py-0.5 font-mono text-xs font-semibold ${ESTILOS_METODO[operacion.metodo] ?? ESTILOS_METODO.GET}`}
          >
            {operacion.metodo}
          </span>

          <code className="min-w-0 break-all font-mono text-xs font-medium text-ink sm:text-sm">
            {segmentosRuta.map((seg, i) =>
              seg.esParametro ? (
                <span key={i} className="rounded-sm bg-gold-soft px-1 py-0.5 font-semibold text-ink">
                  {seg.texto}
                </span>
              ) : (
                <span key={i}>{seg.texto}</span>
              ),
            )}
          </code>

          {operacion.resumen && (
            <span className="text-sm text-muted sm:ml-auto">{operacion.resumen}</span>
          )}

          <span className="inline-flex items-center gap-1 rounded-sm border border-sand bg-panel px-2 py-0.5 text-[11px] font-semibold text-ink">
            {operacion.acceso.publica ? (
              <>
                <Unlock className="size-3 text-success" aria-hidden="true" />
                Pública
              </>
            ) : (
              <>
                <Lock className="size-3 text-muted" aria-hidden="true" />
                Requiere sesión
              </>
            )}
          </span>

          {operacion.deprecated && <Insignia variante="alerta">Obsoleta</Insignia>}
        </button>

        <a
          href={`#${operacion.ancla}`}
          onClick={() => {
            if (!abierta) alAlternar();
          }}
          aria-label={`Enlace directo a ${operacion.metodo} ${operacion.ruta}`}
          title="Enlace directo a esta operación"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-transparent text-muted transition-colors duration-150 ease-salida hover:border-sand hover:bg-panel hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <Link2 className="size-4" aria-hidden="true" />
        </a>
      </div>

      {abierta && (
        <div
          id={`${operacion.ancla}-detalle`}
          className="space-y-5 border-t border-sand bg-panel/60 p-4 sm:p-5"
        >
          {/* Metadatos: operationId, roles y permisos */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-sand bg-white px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink">Roles permitidos:</span>
              {operacion.acceso.publica ? (
                <span className="text-muted">Acceso público (sin sesión)</span>
              ) : operacion.acceso.roles.length > 0 ? (
                <span className="flex flex-wrap gap-1.5">
                  {operacion.acceso.roles.map((rol) => (
                    <Insignia key={rol} variante="neutro">
                      {rol}
                    </Insignia>
                  ))}
                </span>
              ) : (
                <span className="text-danger">Ningún rol configurado</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-muted">
              <span>
                ID: <code className="font-mono text-ink">{operacion.id}</code>
              </span>
              {operacion.permisos.length > 0 && (
                <span>
                  · Permisos:{' '}
                  <code className="font-mono text-ink">{operacion.permisos.join(', ')}</code>
                </span>
              )}
            </div>
          </div>

          {operacion.descripcion && <MarkdownBasico contenido={operacion.descripcion} />}

          {/* Parámetros */}
          {operacion.parametros.length > 0 && (
            <section className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Parámetros
              </h4>
              <div className="overflow-x-auto rounded-md border border-sand bg-white">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-sand bg-panel text-ink">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Nombre</th>
                      <th className="px-3 py-2 font-semibold">Ubicación</th>
                      <th className="px-3 py-2 font-semibold">Tipo</th>
                      <th className="px-3 py-2 font-semibold">Obligatorio</th>
                      <th className="px-3 py-2 font-semibold">Descripción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand">
                    {operacion.parametros.map((param) => {
                      const esquema = param.schema ? resolverRef(documento, param.schema) : null;
                      return (
                        <tr key={`${param.in}:${param.name}`}>
                          <td className="px-3 py-2 font-mono font-semibold text-ink">
                            {param.name}
                          </td>
                          <td className="px-3 py-2 text-muted">
                            {UBICACION_PARAMETRO[param.in] ?? param.in}
                          </td>
                          <td className="px-3 py-2 font-mono text-ink">
                            {esquema ? formatearTipoEsquema(esquema) : 'texto'}
                            {Array.isArray(esquema?.enum) && (
                              <span className="mt-1 block text-[11px] text-muted">
                                [{esquema.enum.join(', ')}]
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {param.required ? (
                              <Insignia variante="aviso">Sí</Insignia>
                            ) : (
                              <span className="text-muted">No</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-ink/90">{param.description ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Cuerpo de la petición */}
          {operacion.requestBody?.content && (
            <section className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Cuerpo de la petición
                {operacion.requestBody.required ? ' (obligatorio)' : ''}
              </h4>
              {Object.entries(operacion.requestBody.content).map(([tipoContenido, detalle]) => {
                const ejemplo = extraerEjemplo(detalle);
                return (
                  <div key={tipoContenido} className="space-y-2.5">
                    <p className="font-mono text-xs font-semibold text-ink">{tipoContenido}</p>
                    {detalle.schema && (
                      <ArbolEsquema documento={documento} esquema={detalle.schema} />
                    )}
                    {ejemplo !== undefined && (
                      <BloqueEjemplo valor={ejemplo} titulo={`Ejemplo (${tipoContenido})`} />
                    )}
                  </div>
                );
              })}
            </section>
          )}

          {/* Respuestas */}
          {codigosRespuesta.length > 0 && (
            <section className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Respuestas
              </h4>

              <div
                role="tablist"
                aria-label={`Códigos de respuesta de ${operacion.metodo} ${operacion.ruta}`}
                className="flex flex-wrap gap-1.5"
              >
                {codigosRespuesta.map((codigo, idx) => {
                  const activo = codigo === codigoSeleccionado;
                  return (
                    <button
                      key={codigo}
                      type="button"
                      role="tab"
                      aria-selected={activo}
                      tabIndex={activo ? 0 : -1}
                      onClick={() => setCodigoActivo(codigo)}
                      onKeyDown={(e) => manejarTecladoPestana(e, idx)}
                      className={`min-h-9 rounded-sm border px-3 py-1 font-mono text-xs font-semibold transition-colors duration-150 ease-salida focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                        activo
                          ? 'border-ink bg-ink text-white'
                          : 'border-sand bg-white text-ink hover:bg-cream'
                      }`}
                    >
                      {codigo}
                    </button>
                  );
                })}
              </div>

              {respuestaResuelta && (
                <div
                  role="tabpanel"
                  className="space-y-3 rounded-md border border-sand bg-white p-3.5"
                >
                  {respuestaResuelta.description && (
                    <p className="text-sm font-medium text-ink">{respuestaResuelta.description}</p>
                  )}

                  {respuestaResuelta.headers && Object.keys(respuestaResuelta.headers).length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-muted">Cabeceras de respuesta</p>
                      <ul className="space-y-1 rounded-md border border-sand bg-panel px-3 py-2 text-xs">
                        {Object.entries(respuestaResuelta.headers).map(([nombre, cab]) => {
                          const cabResuelta = resolverRef(documento, cab);
                          return (
                            <li key={nombre} className="flex flex-wrap gap-2">
                              <code className="font-mono font-semibold text-ink">{nombre}:</code>
                              <span className="text-muted">{cabResuelta?.description ?? '—'}</span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {respuestaResuelta.content &&
                    Object.entries(respuestaResuelta.content).map(([tipoContenido, detalle]) => {
                      const ejemplo = extraerEjemplo(detalle);
                      return (
                        <div key={tipoContenido} className="space-y-2.5">
                          <p className="font-mono text-xs font-semibold text-muted">
                            {tipoContenido}
                          </p>
                          {detalle.schema && (
                            <ArbolEsquema
                              documento={documento}
                              esquema={detalle.schema}
                              abiertoInicial={false}
                            />
                          )}
                          {ejemplo !== undefined && (
                            <BloqueEjemplo
                              valor={ejemplo}
                              titulo={`Ejemplo de respuesta ${codigoSeleccionado}`}
                            />
                          )}
                        </div>
                      );
                    })}
                </div>
              )}
            </section>
          )}

          <ProbarConsulta documento={documento} operacion={operacion} />

          {children}
        </div>
      )}
    </article>
  );
}
