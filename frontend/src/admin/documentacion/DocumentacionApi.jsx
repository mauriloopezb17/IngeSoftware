import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Download, RefreshCw } from 'lucide-react';

import {
  Aviso,
  Boton,
  EncabezadoPantalla,
  EstadoVacio,
  Insignia,
} from '../ui/index.js';
import { CLAVE_DOCUMENTACION, obtenerDocumentacion, urlDescargaSwagger } from './api.js';
import ArbolEsquema from './ArbolEsquema.jsx';
import IndiceDocumentacion from './IndiceDocumentacion.jsx';
import MarkdownBasico from './MarkdownBasico.jsx';
import TarjetaOperacion from './TarjetaOperacion.jsx';
import { agruparOperaciones, filtrarOperaciones } from './utilidades.js';

function EsqueletoDocumentacion() {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">Cargando documentación de la API…</span>
      <div className="space-y-3">
        <div className="h-8 w-72 animate-pulse rounded bg-sand/70 motion-reduce:animate-none" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded bg-sand/70 motion-reduce:animate-none" />
      </div>
      <div className="flex flex-col gap-6 lg:flex-row">
        <div className="h-80 w-full animate-pulse rounded-lg border border-sand bg-white lg:w-72 lg:shrink-0 motion-reduce:animate-none" />
        <div className="flex-1 space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-16 w-full animate-pulse rounded-lg border border-sand bg-white motion-reduce:animate-none"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function ModeloPlegable({ nombre, documento, esquema }) {
  const [abierto, setAbierto] = useState(false);

  return (
    <div className="overflow-hidden rounded-lg border border-sand bg-white">
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
        className="flex min-h-11 w-full items-center gap-2.5 px-4 py-2.5 text-left transition-colors duration-150 ease-salida hover:bg-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        {abierto ? (
          <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden="true" />
        ) : (
          <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
        )}
        <span className="font-mono text-sm font-semibold text-ink">{nombre}</span>
        {esquema.description && (
          <span className="truncate text-xs text-muted">{esquema.description}</span>
        )}
      </button>
      {abierto && (
        <div className="border-t border-sand bg-panel/60 p-4">
          <ArbolEsquema documento={documento} esquema={esquema} abiertoInicial={true} />
        </div>
      )}
    </div>
  );
}

export default function DocumentacionApi() {
  const location = useLocation();
  const [busqueda, setBusqueda] = useState('');
  const [metodo, setMetodo] = useState('');
  const [abiertas, setAbiertas] = useState(() => new Set());
  const [cerradasDesdeHash, setCerradasDesdeHash] = useState(() => new Set());
  const [operacionActiva, setOperacionActiva] = useState('');

  const hashId = location.hash?.startsWith('#op-') ? location.hash.slice(4) : '';

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: CLAVE_DOCUMENTACION,
    queryFn: () => obtenerDocumentacion(),
  });

  const documento = data?.datos ?? null;

  const { grupos, todasLasOperaciones } = useMemo(
    () => agruparOperaciones(documento),
    [documento],
  );

  // Filtra manteniendo la jerarquía de grupos y secciones
  const gruposFiltrados = useMemo(() => {
    const idsVisibles = new Set(
      filtrarOperaciones(todasLasOperaciones, { busqueda, metodo }).map((op) => op.id),
    );
    return grupos
      .map((grupo) => ({
        ...grupo,
        secciones: grupo.secciones
          .map((seccion) => ({
            ...seccion,
            operaciones: seccion.operaciones.filter((op) => idsVisibles.has(op.id)),
          }))
          .filter((seccion) => seccion.operaciones.length > 0),
      }))
      .filter((grupo) => grupo.secciones.length > 0);
  }, [grupos, todasLasOperaciones, busqueda, metodo]);

  const modelos = useMemo(
    () => Object.entries(documento?.components?.schemas ?? {}),
    [documento],
  );

  // Hacer scroll cuando se navega con #op-<operationId>
  useEffect(() => {
    if (!documento || !hashId) return;
    const existe = todasLasOperaciones.some((op) => op.id === hashId);
    if (!existe) return;

    const elemento = document.getElementById(`op-${hashId}`);
    if (elemento && typeof elemento.scrollIntoView === 'function') {
      const reduceMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      elemento.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }, [documento, hashId, todasLasOperaciones]);

  function estaAbierta(id) {
    if (abiertas.has(id)) return true;
    return hashId === id && !cerradasDesdeHash.has(id);
  }

  function alternarOperacion(id) {
    const abiertaAhora = estaAbierta(id);
    if (abiertaAhora) {
      setAbiertas((prev) => {
        if (!prev.has(id)) return prev;
        const siguiente = new Set(prev);
        siguiente.delete(id);
        return siguiente;
      });
      if (hashId === id) {
        setCerradasDesdeHash((prev) => new Set(prev).add(id));
      }
    } else {
      setAbiertas((prev) => new Set(prev).add(id));
      setCerradasDesdeHash((prev) => {
        if (!prev.has(id)) return prev;
        const siguiente = new Set(prev);
        siguiente.delete(id);
        return siguiente;
      });
    }
    setOperacionActiva(id);
  }

  function seleccionarDesdeIndice(op) {
    setAbiertas((prev) => new Set(prev).add(op.id));
    setCerradasDesdeHash((prev) => {
      if (!prev.has(op.id)) return prev;
      const siguiente = new Set(prev);
      siguiente.delete(op.id);
      return siguiente;
    });
    setOperacionActiva(op.id);
  }

  if (isLoading) {
    return <EsqueletoDocumentacion />;
  }

  if (isError) {
    const estado = error?.estado;
    const mensajeError =
      estado === 403
        ? 'Solo un administrador puede ver la documentación de la API.'
        : estado === 503
          ? 'La documentación de la API no está disponible en este momento.'
          : (error?.message ?? 'No se pudo cargar la documentación de la API.');

    return (
      <div className="space-y-4">
        <EncabezadoPantalla titulo="Documentación de la API" />
        <Aviso
          tipo="error"
          titulo="No se pudo cargar el contrato de la API"
          accion={
            estado !== 403 ? (
              <Boton
                variante="secundario"
                tamano="sm"
                icono={RefreshCw}
                cargando={isFetching}
                onClick={() => refetch()}
              >
                Reintentar
              </Boton>
            ) : null
          }
        >
          <p>{mensajeError}</p>
        </Aviso>
      </div>
    );
  }

  const info = documento?.info ?? {};
  const servidorBase = documento?.servers?.[0]?.url ?? '/api';
  const totalVisibles = gruposFiltrados.reduce(
    (acc, g) => acc + g.secciones.reduce((s, sec) => s + sec.operaciones.length, 0),
    0,
  );

  return (
    <div className="space-y-6">
      <EncabezadoPantalla
        titulo={info.title || 'Documentación de la API'}
        descripcion={`Base de la API: ${servidorBase} · ${todasLasOperaciones.length} operaciones documentadas`}
        acciones={
          <>
            {info.version && <Insignia variante="neutro">v{info.version}</Insignia>}
            <Boton
              como="a"
              href={urlDescargaSwagger()}
              download="swagger.yaml"
              variante="primario"
              icono={Download}
            >
              Descargar swagger.yaml
            </Boton>
          </>
        }
      />

      {info.description && (
        <section className="rounded-lg border border-sand bg-white p-4 sm:p-5">
          <MarkdownBasico contenido={info.description} />
        </section>
      )}

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <IndiceDocumentacion
          grupos={gruposFiltrados}
          busqueda={busqueda}
          alCambiarBusqueda={setBusqueda}
          metodo={metodo}
          alCambiarMetodo={setMetodo}
          operacionActiva={operacionActiva || hashId}
          alSeleccionarOperacion={seleccionarDesdeIndice}
          tieneModelos={modelos.length > 0}
        />

        <div className="min-w-0 flex-1 space-y-8">
          {totalVisibles === 0 ? (
            <EstadoVacio
              titulo="Sin coincidencias"
              descripcion="Ninguna operación coincide con el texto o el método seleccionado."
              accion={
                <Boton
                  variante="secundario"
                  onClick={() => {
                    setBusqueda('');
                    setMetodo('');
                  }}
                >
                  Limpiar filtros
                </Boton>
              }
            />
          ) : (
            gruposFiltrados.map((grupo) => (
              <section key={grupo.nombre} className="space-y-5">
                <div className="border-b border-sand pb-2">
                  <h2 className="font-body text-lg font-semibold text-ink">{grupo.nombre}</h2>
                </div>

                {grupo.secciones.map((seccion) => (
                  <div key={seccion.nombre} className="space-y-3">
                    <div>
                      <h3 className="font-body text-base font-semibold text-ink">
                        {seccion.nombre}
                      </h3>
                      {seccion.descripcion && (
                        <p className="mt-0.5 text-sm text-muted">{seccion.descripcion}</p>
                      )}
                    </div>

                    <div className="space-y-3">
                      {seccion.operaciones.map((op) => (
                        <TarjetaOperacion
                          key={op.id}
                          documento={documento}
                          operacion={op}
                          abierta={estaAbierta(op.id)}
                          alAlternar={() => alternarOperacion(op.id)}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </section>
            ))
          )}

          {modelos.length > 0 && (
            <section id="modelos" className="scroll-mt-24 space-y-3">
              <div className="border-b border-sand pb-2">
                <h2 className="font-body text-lg font-semibold text-ink">Modelos</h2>
                <p className="mt-0.5 text-sm text-muted">
                  Esquemas reutilizables definidos en <code className="font-mono text-xs">components.schemas</code>.
                </p>
              </div>
              <div className="space-y-2.5">
                {modelos.map(([nombre, esquema]) => (
                  <ModeloPlegable
                    key={nombre}
                    nombre={nombre}
                    documento={documento}
                    esquema={esquema}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
