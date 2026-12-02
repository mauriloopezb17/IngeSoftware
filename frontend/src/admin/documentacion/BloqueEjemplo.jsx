import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';

// Bloque de código con formato JSON/texto y botón de copiado con confirmación visible.
export default function BloqueEjemplo({ valor, titulo = 'Ejemplo', className = '' }) {
  const [copiado, setCopiado] = useState(false);

  const texto =
    typeof valor === 'string'
      ? valor
      : JSON.stringify(valor, null, 2);

  useEffect(() => {
    if (!copiado) return undefined;
    const id = setTimeout(() => setCopiado(false), 2000);
    return () => clearTimeout(id);
  }, [copiado]);

  async function copiar() {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(texto);
      }
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  }

  return (
    <div className={`overflow-hidden rounded-md border border-sand bg-white ${className}`}>
      <div className="flex items-center justify-between gap-2 border-b border-sand bg-panel px-3 py-2">
        <span className="text-xs font-semibold text-ink">{titulo}</span>
        <button
          type="button"
          onClick={copiar}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-sm border border-sand bg-white px-2.5 py-1 text-xs font-semibold text-ink transition-[background-color,transform] duration-150 ease-salida hover:bg-cream active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          {copiado ? (
            <>
              <Check className="size-3.5 text-success" aria-hidden="true" />
              <span>Copiado</span>
            </>
          ) : (
            <>
              <Copy className="size-3.5 text-muted" aria-hidden="true" />
              <span>Copiar</span>
            </>
          )}
        </button>
      </div>
      <pre className="max-h-96 overflow-auto p-3 font-mono text-xs leading-relaxed text-ink">
        <code>{texto}</code>
      </pre>
      <span className="sr-only" aria-live="polite">
        {copiado ? 'Ejemplo copiado al portapapeles.' : ''}
      </span>
    </div>
  );
}
