import { useState } from 'react';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';

const METODOS = [
  { valor: '', etiqueta: 'Todos' },
  { valor: 'GET', etiqueta: 'GET' },
  { valor: 'POST', etiqueta: 'POST' },
  { valor: 'PATCH', etiqueta: 'PATCH' },
  { valor: 'DELETE', etiqueta: 'DELETE' },
];

export default function IndiceDocumentacion({
  grupos,
  busqueda,
  alCambiarBusqueda,
  metodo,
  alCambiarMetodo,
  operacionActiva,
  alSeleccionarOperacion,
  tieneModelos = false,
}) {
  const [abiertoMovil, setAbiertoMovil] = useState(false);

  const contenidoIndice = (
    <div className="space-y-4">
      <div>
        <label htmlFor="doc-buscar" className="block text-xs font-semibold text-ink">
          Buscar endpoint
        </label>
        <div className="relative mt-1.5">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            id="doc-buscar"
            type="search"
            value={busqueda}
            onChange={(e) => alCambiarBusqueda(e.target.value)}
            placeholder="Ruta, resumen o ID…"
            className="min-h-11 w-full rounded-md border border-sand bg-white py-2 pr-3 pl-9 text-sm text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink lg:min-h-9"
          />
        </div>
      </div>

      <div>
        <span className="block text-xs font-semibold text-ink">Método</span>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por método HTTP">
          {METODOS.map((m) => {
            const activo = metodo === m.valor;
            return (
              <button
                key={m.etiqueta}
                type="button"
                aria-pressed={activo}
                onClick={() => alCambiarMetodo(m.valor)}
                className={`min-h-9 rounded-sm border px-2.5 py-1 font-mono text-xs font-semibold transition-colors duration-150 ease-salida focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                  activo
                    ? 'border-ink bg-ink text-white'
                    : 'border-sand bg-white text-ink hover:bg-cream'
                }`}
              >
                {m.etiqueta}
              </button>
            );
          })}
        </div>
      </div>

      <nav aria-label="Índice de endpoints" className="space-y-4">
        {grupos.length === 0 ? (
          <p className="text-xs text-muted">Ningún endpoint coincide con la búsqueda.</p>
        ) : (
          grupos.map((grupo) => (
            <div key={grupo.nombre} className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {grupo.nombre}
              </p>
              <div className="space-y-2.5">
                {grupo.secciones.map((seccion) => (
                  <div key={seccion.nombre} className="space-y-1">
                    <p className="text-xs font-semibold text-ink">{seccion.nombre}</p>
                    <ul className="space-y-0.5">
                      {seccion.operaciones.map((op) => {
                        const activa = operacionActiva === op.id;
                        return (
                          <li key={op.id}>
                            <a
                              href={`#${op.ancla}`}
                              onClick={() => {
                                alSeleccionarOperacion(op);
                                setAbiertoMovil(false);
                              }}
                              className={`flex min-h-9 items-center gap-2 rounded-sm px-2 py-1 text-xs transition-colors duration-150 ease-salida focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                                activa
                                  ? 'bg-gold-soft font-semibold text-ink'
                                  : 'text-ink/85 hover:bg-cream'
                              }`}
                            >
                              <span className="w-12 shrink-0 font-mono text-[10px] font-bold uppercase text-muted">
                                {op.metodo}
                              </span>
                              <span className="truncate font-mono">{op.ruta}</span>
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}

        {tieneModelos && (
          <div className="border-t border-sand pt-3">
            <a
              href="#modelos"
              onClick={() => setAbiertoMovil(false)}
              className="flex min-h-9 items-center rounded-sm px-2 py-1 text-xs font-semibold text-ink hover:bg-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Modelos (esquemas)
            </a>
          </div>
        )}
      </nav>
    </div>
  );

  return (
    <aside className="lg:w-72 xl:w-80 lg:shrink-0">
      {/* Selector desplegable en móvil y tablet pequeña */}
      <div className="rounded-lg border border-sand bg-white p-3 lg:hidden">
        <button
          type="button"
          onClick={() => setAbiertoMovil((v) => !v)}
          aria-expanded={abiertoMovil}
          aria-controls="indice-movil-contenido"
          className="flex min-h-11 w-full items-center justify-between gap-2 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <span>Índice y filtros de la API</span>
          {abiertoMovil ? (
            <ChevronUp className="size-4 text-muted" aria-hidden="true" />
          ) : (
            <ChevronDown className="size-4 text-muted" aria-hidden="true" />
          )}
        </button>
        {abiertoMovil && (
          <div id="indice-movil-contenido" className="mt-3 border-t border-sand pt-3">
            {contenidoIndice}
          </div>
        )}
      </div>

      {/* Índice fijo en escritorio */}
      <div className="hidden rounded-lg border border-sand bg-white p-4 lg:sticky lg:top-6 lg:block lg:max-h-[calc(100vh-5rem)] lg:overflow-y-auto">
        {contenidoIndice}
      </div>
    </aside>
  );
}
