// Renderizador mínimo de Markdown para las descripciones de docs/api/swagger.yaml.
// Produce elementos de React sin usar dangerouslySetInnerHTML y solo acepta enlaces http(s).

const REGEX_INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;

function esUrlHttpSegura(url) {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function renderizarInline(texto) {
  if (!texto) return null;
  const partes = texto.split(REGEX_INLINE);

  return partes.map((parte, indice) => {
    if (!parte) return null;

    if (parte.startsWith('**') && parte.endsWith('**') && parte.length > 4) {
      return (
        <strong key={indice} className="font-semibold text-ink">
          {parte.slice(2, -2)}
        </strong>
      );
    }

    if (parte.startsWith('`') && parte.endsWith('`') && parte.length > 2) {
      return (
        <code
          key={indice}
          className="rounded-sm border border-sand bg-panel px-1.5 py-0.5 font-mono text-[0.85em] text-ink"
        >
          {parte.slice(1, -1)}
        </code>
      );
    }

    const matchEnlace = parte.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (matchEnlace) {
      const [, etiqueta, url] = matchEnlace;
      if (esUrlHttpSegura(url)) {
        return (
          <a
            key={indice}
            href={url.trim()}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-ink underline decoration-gold decoration-2 underline-offset-2 hover:text-gold-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {etiqueta}
          </a>
        );
      }
      return <span key={indice}>{etiqueta}</span>;
    }

    return <span key={indice}>{parte}</span>;
  });
}

function esFilaTabla(linea) {
  const recortada = linea.trim();
  return recortada.startsWith('|') && recortada.endsWith('|');
}

function esSeparadorTabla(linea) {
  const recortada = linea.trim();
  return /^\|(\s*:?-{3,}:?\s*\|)+$/.test(recortada);
}

function parsearCeldas(linea) {
  return linea
    .trim()
    .slice(1, -1)
    .split('|')
    .map((c) => c.trim());
}

export default function MarkdownBasico({ contenido, className = '' }) {
  if (!contenido || typeof contenido !== 'string') return null;

  const lineas = contenido.replace(/\r\n/g, '\n').split('\n');
  const bloques = [];
  let i = 0;

  while (i < lineas.length) {
    const linea = lineas[i];
    const recortada = linea.trim();

    if (!recortada) {
      i += 1;
      continue;
    }

    // Tabla simple
    if (esFilaTabla(recortada) && i + 1 < lineas.length && esSeparadorTabla(lineas[i + 1])) {
      const encabezados = parsearCeldas(recortada);
      i += 2;
      const filas = [];
      while (i < lineas.length && esFilaTabla(lineas[i])) {
        filas.push(parsearCeldas(lineas[i]));
        i += 1;
      }
      bloques.push({ tipo: 'tabla', encabezados, filas });
      continue;
    }

    // Lista con "-"
    if (recortada.startsWith('- ')) {
      const elementos = [];
      while (i < lineas.length && lineas[i].trim().startsWith('- ')) {
        const partes = [lineas[i].trim().slice(2)];
        i += 1;
        // Una línea con sangría que no abre otro elemento es la continuación del actual.
        while (i < lineas.length && /^\s+\S/.test(lineas[i]) && !lineas[i].trim().startsWith('- ')) {
          partes.push(lineas[i].trim());
          i += 1;
        }
        elementos.push(partes.join(' '));
      }
      bloques.push({ tipo: 'lista', elementos });
      continue;
    }

    // Párrafo
    const parrafo = [];
    while (
      i < lineas.length &&
      lineas[i].trim() !== '' &&
      !lineas[i].trim().startsWith('- ') &&
      !(esFilaTabla(lineas[i]) && i + 1 < lineas.length && esSeparadorTabla(lineas[i + 1]))
    ) {
      parrafo.push(lineas[i].trim());
      i += 1;
    }
    bloques.push({ tipo: 'parrafo', texto: parrafo.join(' ') });
  }

  return (
    <div className={`space-y-2.5 text-sm leading-relaxed text-ink/90 ${className}`}>
      {bloques.map((bloque, idx) => {
        if (bloque.tipo === 'lista') {
          return (
            <ul key={idx} className="list-disc space-y-1 pl-5">
              {bloque.elementos.map((el, j) => (
                <li key={j}>{renderizarInline(el)}</li>
              ))}
            </ul>
          );
        }

        if (bloque.tipo === 'tabla') {
          return (
            <div key={idx} className="overflow-x-auto rounded-md border border-sand">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-panel text-ink">
                  <tr>
                    {bloque.encabezados.map((enc, j) => (
                      <th key={j} className="border-b border-sand px-3 py-2 font-semibold">
                        {renderizarInline(enc)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand bg-white">
                  {bloque.filas.map((fila, fIdx) => (
                    <tr key={fIdx}>
                      {fila.map((celda, cIdx) => (
                        <td key={cIdx} className="px-3 py-2">
                          {renderizarInline(celda)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        return <p key={idx}>{renderizarInline(bloque.texto)}</p>;
      })}
    </div>
  );
}
