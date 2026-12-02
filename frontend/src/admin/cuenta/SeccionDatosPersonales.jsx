import { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { extraerErroresApi } from '../contenido/componentes/errores.js';
import { CLAVE_SESION } from '../sesion/api.js';
import { useSesion } from '../sesion/SesionContexto.js';
import { Aviso, Boton, CampoTexto, useToast } from '../ui/index.js';
import { actualizarMiCuenta } from './api.js';

export default function SeccionDatosPersonales() {
  const { usuario } = useSesion();
  const queryClient = useQueryClient();
  const toast = useToast();
  const idTitulo = useId();

  const [nombreCompleto, setNombreCompleto] = useState(usuario?.nombreCompleto ?? '');
  const [telefono, setTelefono] = useState(usuario?.telefono ?? '');
  const [erroresCampo, setErroresCampo] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');

  const { mutate, isPending } = useMutation({
    mutationFn: actualizarMiCuenta,
    onSuccess: (sesionActualizada) => {
      queryClient.setQueryData(CLAVE_SESION, sesionActualizada);
      setNombreCompleto(sesionActualizada.nombreCompleto ?? '');
      setTelefono(sesionActualizada.telefono ?? '');
      setErroresCampo({});
      setErrorGeneral('');
      toast.exito('Tus datos se guardaron.');
    },
    onError: (err) => {
      const { general, campos } = extraerErroresApi(err);
      setErroresCampo(campos);
      setErrorGeneral(general);
    },
  });

  function enviar(evento) {
    evento.preventDefault();
    setErroresCampo({});
    setErrorGeneral('');

    mutate({
      nombreCompleto: nombreCompleto.trim(),
      telefono: telefono.trim() || null,
    });
  }

  return (
    <section
      aria-labelledby={idTitulo}
      className="rounded-lg border border-sand bg-white p-5 sm:p-6"
    >
      <h2 id={idTitulo} className="text-lg font-semibold text-ink">
        Tus datos
      </h2>

      <form onSubmit={enviar} noValidate className="mt-4 flex flex-col gap-4">
        {errorGeneral && (
          <Aviso tipo="error">
            <p>{errorGeneral}</p>
          </Aviso>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <CampoTexto
            etiqueta="Nombre completo"
            value={nombreCompleto}
            onChange={(e) => setNombreCompleto(e.target.value)}
            maxLength={120}
            error={erroresCampo.nombreCompleto}
            disabled={isPending}
          />

          <CampoTexto
            etiqueta="Teléfono"
            type="tel"
            autoComplete="tel"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            maxLength={20}
            placeholder="Ej. +59171234567"
            ayuda="Celular o WhatsApp. Opcional."
            error={erroresCampo.telefono}
            disabled={isPending}
          />
        </div>

        <dl className="grid gap-3 rounded-md border border-sand bg-panel p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
              Correo electrónico
            </dt>
            <dd className="mt-0.5 break-all text-ink">{usuario?.correo}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Cargo</dt>
            <dd className="mt-0.5 text-ink">{usuario?.cargo || 'Sin cargo'}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Rol</dt>
            <dd className="mt-0.5 text-ink">{usuario?.rol?.nombre}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Sede</dt>
            <dd className="mt-0.5 text-ink">{usuario?.sede?.nombre ?? 'Todas las sedes'}</dd>
          </div>
          {usuario?.rol?.codigo === 'COORDINADOR' && (
            <div className="sm:col-span-2">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                Grupos asignados
              </dt>
              <dd className="mt-0.5 text-ink">
                {usuario.gruposAsignados?.length
                  ? usuario.gruposAsignados.map((g) => g.nombre).join(', ')
                  : 'Ninguno'}
              </dd>
            </div>
          )}
        </dl>

        <p className="text-xs text-muted">Para cambiar estos datos, pide al administrador.</p>

        <div className="flex justify-end">
          <Boton type="submit" variante="primario" cargando={isPending}>
            {isPending ? 'Guardando…' : 'Guardar cambios'}
          </Boton>
        </div>
      </form>
    </section>
  );
}
