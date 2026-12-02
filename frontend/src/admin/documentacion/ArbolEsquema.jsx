import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

import Insignia from '../ui/Insignia.jsx';
import { formatearTipoEsquema, resolverRef } from './utilidades.js';

const MAX_PROFUNDIDAD = 12;

function obtenerRestricciones(esquema) {
  const lista = [];
  if (esquema.default !== undefined) lista.push(`por defecto: ${JSON.stringify(esquema.default)}`);
  if (esquema.minimum !== undefined) lista.push(`mín: ${esquema.minimum}`);
  if (esquema.maximum !== undefined) lista.push(`máx: ${esquema.maximum}`);
  if (esquema.minLength !== undefined) lista.push(`largo mín: ${esquema.minLength}`);
  if (esquema.maxLength !== undefined) lista.push(`largo máx: ${esquema.maxLength}`);
  if (esquema.minItems !== undefined) lista.push(`elementos mín: ${esquema.minItems}`);
  if (esquema.maxItems !== undefined) lista.push(`elementos máx: ${esquema.maxItems}`);
  if (esquema.pattern) lista.push(`patrón: ${esquema.pattern}`);
  if (esquema.additionalProperties === false) lista.push('sin propiedades extra');
  return lista;
}

function NodoEsquema({
  documento,
  esquema: esquemaEntrada,
  nombre = null,
  obligatorio = false,
  visitados = new Set(),
  profundidad = 0,
  abiertoInicial = false,
}) {
  const [abierto, setAbierto] = useState(abiertoInicial);

  if (!esquemaEntrada || typeof esquemaEntrada !== 'object') return null;

  const refOriginal = esquemaEntrada.$ref;
  const esquema = resolverRef(documento, esquemaEntrada, visitados);
  const siguientesVisitados = new Set(visitados);
  if (refOriginal) siguientesVisitados.add(refOriginal);

  const esCiclico = Boolean(esquema.$refCiclico);
  const tipo = formatearTipoEsquema(esquema);
  const restricciones = obtenerRestricciones(esquema);

  const propiedades = !esCiclico && esquema.properties ? Object.entries(esquema.properties) : [];
  const requeridos = new Set(Array.isArray(esquema.required) ? esquema.required : []);
  const items = !esCiclico && esquema.items ? esquema.items : null;
  const variantesAllOf = !esCiclico && Array.isArray(esquema.allOf) ? esquema.allOf : null;
  const variantesOneOf = !esCiclico && Array.isArray(esquema.oneOf) ? esquema.oneOf : null;
  const variantesAnyOf = !esCiclico && Array.isArray(esquema.anyOf) ? esquema.anyOf : null;

  const tieneHijos =
    !esCiclico &&
    profundidad < MAX_PROFUNDIDAD &&
    (propiedades.length > 0 ||
      Boolean(items) ||
      Boolean(variantesAllOf?.length) ||
      Boolean(variantesOneOf?.length) ||
      Boolean(variantesAnyOf?.length));

  return (
    <div className={profundidad > 0 ? 'border-l border-sand pl-3.5' : ''}>
      <div className="py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {tieneHijos ? (
            <button
              type="button"
              onClick={() => setAbierto((v) => !v)}
              aria-expanded={abierto}
              className="inline-flex min-h-8 items-center gap-1 rounded-sm px-1 text-left font-mono text-xs font-semibold text-ink transition-colors duration-150 ease-salida hover:bg-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {abierto ? (
                <ChevronDown className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
              ) : (
                <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
              )}
              <span>{nombre ?? (esquema.$nombreRef || 'objeto')}</span>
            </button>
          ) : (
            nombre && <span className="font-mono text-xs font-semibold text-ink">{nombre}</span>
          )}

          <span className="rounded-sm border border-sand bg-panel px-1.5 py-0.5 font-mono text-[11px] text-ink">
            {tipo}
          </span>

          {obligatorio && <Insignia variante="aviso">obligatorio</Insignia>}
          {esquema.readOnly && <Insignia variante="apagado">solo lectura</Insignia>}
          {esquema.writeOnly && <Insignia variante="neutro">solo escritura</Insignia>}
          {esquema.deprecated && <Insignia variante="alerta">obsoleto</Insignia>}
          {esCiclico && (
            <Insignia variante="apagado">referencia circular: {esquema.$nombreRef}</Insignia>
          )}
        </div>

        {esquema.description && (
          <p className="mt-1 text-xs text-muted">{esquema.description}</p>
        )}

        {Array.isArray(esquema.enum) && esquema.enum.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-semibold text-muted">Valores:</span>
            {esquema.enum.map((val) => (
              <code
                key={String(val)}
                className="rounded-sm border border-sand bg-panel px-1.5 py-0.5 font-mono text-ink"
              >
                {String(val)}
              </code>
            ))}
          </div>
        )}

        {restricciones.length > 0 && (
          <p className="mt-1 font-mono text-[11px] text-muted">{restricciones.join(' · ')}</p>
        )}
      </div>

      {tieneHijos && abierto && (
        <div className="mt-1 space-y-1">
          {propiedades.map(([clave, subEsquema]) => (
            <NodoEsquema
              key={clave}
              documento={documento}
              esquema={subEsquema}
              nombre={clave}
              obligatorio={requeridos.has(clave)}
              visitados={siguientesVisitados}
              profundidad={profundidad + 1}
              abiertoInicial={profundidad < 1}
            />
          ))}

          {items && (
            <NodoEsquema
              documento={documento}
              esquema={items}
              nombre="elementos[]"
              visitados={siguientesVisitados}
              profundidad={profundidad + 1}
              abiertoInicial={profundidad < 1}
            />
          )}

          {variantesAllOf && (
            <div className="space-y-1">
              <p className="font-mono text-[11px] font-semibold text-muted">Combina todos (allOf):</p>
              {variantesAllOf.map((sub, idx) => (
                <NodoEsquema
                  key={idx}
                  documento={documento}
                  esquema={sub}
                  nombre={`parte ${idx + 1}`}
                  visitados={siguientesVisitados}
                  profundidad={profundidad + 1}
                  abiertoInicial={true}
                />
              ))}
            </div>
          )}

          {variantesOneOf && (
            <div className="space-y-1">
              <p className="font-mono text-[11px] font-semibold text-muted">Una de las opciones (oneOf):</p>
              {variantesOneOf.map((sub, idx) => (
                <NodoEsquema
                  key={idx}
                  documento={documento}
                  esquema={sub}
                  nombre={`opción ${idx + 1}`}
                  visitados={siguientesVisitados}
                  profundidad={profundidad + 1}
                  abiertoInicial={false}
                />
              ))}
            </div>
          )}

          {variantesAnyOf && (
            <div className="space-y-1">
              <p className="font-mono text-[11px] font-semibold text-muted">Cualquiera de (anyOf):</p>
              {variantesAnyOf.map((sub, idx) => (
                <NodoEsquema
                  key={idx}
                  documento={documento}
                  esquema={sub}
                  nombre={`opción ${idx + 1}`}
                  visitados={siguientesVisitados}
                  profundidad={profundidad + 1}
                  abiertoInicial={false}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Árbol plegable de un esquema OpenAPI 3.1.
export default function ArbolEsquema({ documento, esquema, abiertoInicial = true, className = '' }) {
  if (!esquema) return null;
  return (
    <div className={`rounded-md border border-sand bg-white px-3.5 py-2.5 ${className}`}>
      <NodoEsquema
        documento={documento}
        esquema={esquema}
        abiertoInicial={abiertoInicial}
      />
    </div>
  );
}
