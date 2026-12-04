import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Mail, Send } from 'lucide-react';

import Dialogo from '../componentes/Dialogo.jsx';
import { extraerErroresApi } from '../contenido/componentes/errores.js';
import { CLAVE_GRUPOS, listarGrupos } from '../contenido/grupos/api.js';
import { Aviso, Boton, CampoCasilla, CampoSelect, CampoTexto, useToast } from '../ui/index.js';
import {
  actualizarUsuario,
  CLAVE_CONFIG_USUARIOS,
  CLAVE_USUARIOS,
  crearUsuario,
  enviarEnlaceContrasenaUsuario,
  obtenerConfiguracionUsuarios,
  reenviarInvitacionUsuario,
  ROLES_USUARIO,
} from './api.js';

const DESCRIPCION_ROL = {
  ADMINISTRADOR: 'Acceso total al panel, usuarios, bitácora y todas las sedes.',
  PARROCO: 'Aprueba y publica noticias y contenido pastoral de su sede.',
  SECRETARIA: 'Gestiona avisos, calendario, horarios, proclamas, boletines y páginas.',
  MARKETING: 'Redacta noticias y gestiona multimedia y videos de su sede.',
  COORDINADOR: 'Edita la página, galería y contacto de sus grupos asignados.',
};

export default function FormularioUsuario({ usuario, sedes = [], onGuardado, onCerrar }) {
  const esEdicion = Boolean(usuario);
  const queryClient = useQueryClient();
  const toast = useToast();

  const [nombreCompleto, setNombreCompleto] = useState(usuario?.nombreCompleto ?? '');
  const [correo, setCorreo] = useState(usuario?.correo ?? '');
  const [telefono, setTelefono] = useState(usuario?.telefono ?? '');
  const [cargo, setCargo] = useState(usuario?.cargo ?? '');
  const [rol, setRol] = useState(usuario?.rol?.codigo ?? 'SECRETARIA');
  const [sedeId, setSedeId] = useState(
    usuario?.sede?.id ? String(usuario.sede.id) : sedes[0]?.id ? String(sedes[0].id) : '',
  );
  const [grupoIds, setGrupoIds] = useState(() =>
    (usuario?.gruposAsignados ?? []).map((g) => g.id),
  );
  const [modoAccesoUsuario, setModoAccesoUsuario] = useState(null);
  const [contrasena, setContrasena] = useState('');
  const [activo, setActivo] = useState(usuario?.activo ?? true);
  const [dosPasosExigido, setDosPasosExigido] = useState(Boolean(usuario?.dosPasos?.exigida));
  const [confirmacionAccion, setConfirmacionAccion] = useState(null);
  const [erroresCampo, setErroresCampo] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');

  const configQuery = useQuery({
    queryKey: CLAVE_CONFIG_USUARIOS,
    queryFn: () => obtenerConfiguracionUsuarios(),
    staleTime: 60_000,
  });
  const correoHabilitado = configQuery.data?.correoHabilitado ?? true;
  const modoAcceso = modoAccesoUsuario ?? (correoHabilitado ? 'invitacion' : 'contrasena');

  const sedeSeleccionada = sedes.find((s) => String(s.id) === String(sedeId));
  const gruposQuery = useQuery({
    queryKey: [...CLAVE_GRUPOS, 'selector-usuario', sedeSeleccionada?.slug ?? ''],
    queryFn: () => listarGrupos({ sede: sedeSeleccionada.slug, porPagina: 100 }),
    enabled: rol === 'COORDINADOR' && Boolean(sedeSeleccionada?.slug),
  });
  const gruposDisponibles = gruposQuery.data ?? [];

  function toggleGrupo(idGrupo) {
    setGrupoIds((actual) =>
      actual.includes(idGrupo) ? actual.filter((id) => id !== idGrupo) : [...actual, idGrupo],
    );
  }

  const { mutate, isPending } = useMutation({
    mutationFn: (cuerpo) =>
      esEdicion ? actualizarUsuario(usuario.id, cuerpo) : crearUsuario(cuerpo),
    onSuccess: (guardado) => {
      queryClient.invalidateQueries({ queryKey: CLAVE_USUARIOS });
      onGuardado(guardado);
    },
    onError: (err) => {
      const { general, campos } = extraerErroresApi(err);
      setErroresCampo(campos);
      setErrorGeneral(general);
    },
  });

  const reenviarMut = useMutation({
    mutationFn: () => reenviarInvitacionUsuario(usuario.id),
    onSuccess: () => {
      setConfirmacionAccion(null);
      setErrorGeneral('');
      queryClient.invalidateQueries({ queryKey: CLAVE_USUARIOS });
      toast.exito(`Se reenvió la invitación a «${usuario.correo}».`);
    },
    onError: (err) => {
      setConfirmacionAccion(null);
      setErrorGeneral(err.message);
    },
  });

  const enviarEnlaceMut = useMutation({
    mutationFn: () => enviarEnlaceContrasenaUsuario(usuario.id),
    onSuccess: () => {
      setConfirmacionAccion(null);
      setErrorGeneral('');
      toast.exito(`Se envió un enlace para restablecer la contraseña a «${usuario.correo}».`);
    },
    onError: (err) => {
      setConfirmacionAccion(null);
      setErrorGeneral(err.message);
    },
  });

  const ocupado = isPending || reenviarMut.isPending || enviarEnlaceMut.isPending;

  function enviar(evento) {
    evento.preventDefault();
    setErroresCampo({});
    setErrorGeneral('');

    const cuerpo = {
      nombreCompleto: nombreCompleto.trim(),
      correo: correo.trim(),
      telefono: telefono.trim() || null,
      cargo: cargo.trim() || null,
      rol,
      sedeId: sedeId ? Number(sedeId) : null,
      activo,
      ...(rol === 'COORDINADOR' ? { grupoIds } : {}),
    };
    if (esEdicion) {
      cuerpo.dosPasosExigido = dosPasosExigido;
    } else if (modoAcceso === 'invitacion') {
      cuerpo.enviarInvitacion = true;
    } else {
      cuerpo.contrasena = contrasena;
    }
    mutate(cuerpo);
  }

  return (
    <Dialogo
      titulo={esEdicion ? `Editar usuario «${usuario.nombreCompleto}»` : 'Nuevo usuario'}
      onCerrar={isPending ? () => {} : onCerrar}
      ancho="max-w-xl"
    >
      <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
        {errorGeneral && (
          <Aviso tipo="error">
            <p>{errorGeneral}</p>
          </Aviso>
        )}

        <fieldset className="flex flex-col gap-4 rounded-md border border-sand bg-panel/50 p-4">
          <legend className="px-1 text-sm font-semibold text-ink">Datos de la persona</legend>

          <CampoTexto
            etiqueta="Nombre completo"
            value={nombreCompleto}
            onChange={(e) => setNombreCompleto(e.target.value)}
            maxLength={120}
            placeholder="Ej. María Elena Quispe"
            error={erroresCampo.nombreCompleto}
            disabled={isPending}
          />

          <CampoTexto
            etiqueta="Correo electrónico"
            type="email"
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
            maxLength={120}
            placeholder="nombre@pasionistas.org.bo"
            error={erroresCampo.correo}
            disabled={isPending}
          />

          <div className="grid gap-4 sm:grid-cols-2">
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

            <CampoTexto
              etiqueta="Cargo"
              value={cargo}
              onChange={(e) => setCargo(e.target.value)}
              maxLength={80}
              placeholder="Ej. Secretaria parroquial"
              ayuda="Opcional."
              error={erroresCampo.cargo}
              disabled={isPending}
            />
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-4 rounded-md border border-sand bg-panel/50 p-4">
          <legend className="px-1 text-sm font-semibold text-ink">Acceso al panel</legend>

          <div className="grid gap-4 sm:grid-cols-2">
            <CampoSelect
              etiqueta="Rol"
              value={rol}
              onChange={(e) => setRol(e.target.value)}
              ayuda={DESCRIPCION_ROL[rol]}
              error={erroresCampo.rol}
              disabled={isPending}
            >
              {ROLES_USUARIO.map((r) => (
                <option key={r.codigo} value={r.codigo}>
                  {r.nombre}
                </option>
              ))}
            </CampoSelect>

            <CampoSelect
              etiqueta={rol === 'ADMINISTRADOR' ? 'Sede (opcional para Administrador)' : 'Sede'}
              value={sedeId}
              onChange={(e) => {
                setSedeId(e.target.value);
                setGrupoIds([]);
              }}
              error={erroresCampo.sedeId}
              disabled={isPending}
            >
              {rol === 'ADMINISTRADOR' && <option value="">Sin sede asignada</option>}
              {sedes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </CampoSelect>
          </div>

          {rol === 'COORDINADOR' && (
            <fieldset className="flex flex-col gap-2 rounded-md border border-sand bg-white p-3.5">
              <legend className="px-1 text-sm font-semibold text-ink">Grupos que coordina</legend>
              {!sedeSeleccionada ? (
                <p className="text-xs text-muted">Elige primero una sede para ver sus grupos.</p>
              ) : gruposQuery.isPending ? (
                <p className="text-xs text-muted">Cargando grupos de {sedeSeleccionada.nombre}…</p>
              ) : gruposDisponibles.length === 0 ? (
                <p className="text-xs text-muted">No hay grupos registrados en esta sede.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {gruposDisponibles.map((g) => (
                    <CampoCasilla
                      key={g.id}
                      etiqueta={g.nombre}
                      checked={grupoIds.includes(g.id)}
                      onChange={() => toggleGrupo(g.id)}
                      disabled={isPending}
                    />
                  ))}
                </div>
              )}
              {erroresCampo.grupoIds && (
                <p className="flex items-start gap-1.5 text-sm text-danger">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span>{erroresCampo.grupoIds}</span>
                </p>
              )}
            </fieldset>
          )}

          {!esEdicion && (
            <fieldset className="flex flex-col gap-3 rounded-md border border-sand bg-white p-3.5">
              <legend className="px-1 text-sm font-semibold text-ink">
                ¿Cómo entra la persona?
              </legend>

              <label
                className={`flex items-start gap-2.5 text-sm ${
                  !correoHabilitado ? 'cursor-not-allowed text-muted' : 'cursor-pointer text-ink'
                }`}
              >
                <input
                  type="radio"
                  name="modoAcceso"
                  value="invitacion"
                  checked={modoAcceso === 'invitacion'}
                  onChange={() => setModoAccesoUsuario('invitacion')}
                  disabled={ocupado || !correoHabilitado}
                  className="mt-0.5 size-4 accent-ink"
                />
                <span>
                  <span className="block font-medium">
                    Enviarle una invitación por correo (recomendado)
                  </span>
                  <span className="block text-xs text-muted">
                    {correoHabilitado
                      ? 'La persona recibirá un enlace válido por 72 horas para elegir su contraseña.'
                      : 'El envío de correos no está configurado.'}
                  </span>
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink">
                <input
                  type="radio"
                  name="modoAcceso"
                  value="contrasena"
                  checked={modoAcceso === 'contrasena'}
                  onChange={() => setModoAccesoUsuario('contrasena')}
                  disabled={ocupado}
                  className="mt-0.5 size-4 accent-ink"
                />
                <span>
                  <span className="block font-medium">Escribir una contraseña inicial</span>
                  <span className="block text-xs text-muted">
                    Úsalo cuando no haya correo configurado o prefieras entregar la clave en persona.
                  </span>
                </span>
              </label>

              {modoAcceso === 'contrasena' && (
                <div className="pt-1">
                  <CampoTexto
                    etiqueta="Contraseña inicial"
                    type="password"
                    value={contrasena}
                    onChange={(e) => setContrasena(e.target.value)}
                    ayuda="Mínimo 10 caracteres."
                    error={erroresCampo.contrasena}
                    disabled={ocupado}
                  />
                </div>
              )}
            </fieldset>
          )}

          {esEdicion && (
            <div className="rounded-md border border-sand bg-white px-3 py-2.5">
              <CampoCasilla
                etiqueta="Exigir verificación en dos pasos"
                ayuda={
                  !correoHabilitado && !dosPasosExigido
                    ? 'Requiere tener configurado el envío de correos.'
                    : 'La persona deberá ingresar un código enviado a su correo al iniciar sesión y no podrá desactivarla.'
                }
                checked={dosPasosExigido}
                onChange={(e) => setDosPasosExigido(e.target.checked)}
                disabled={ocupado || (!correoHabilitado && !dosPasosExigido)}
              />
            </div>
          )}

          <div className="rounded-md border border-sand bg-white px-3 py-2.5">
            <CampoCasilla
              etiqueta="Usuario activo"
              checked={activo}
              onChange={(e) => setActivo(e.target.checked)}
              disabled={ocupado}
            />
          </div>

          {esEdicion && (usuario.estadoAcceso !== 'ACTIVA' || usuario.activo) && (
            <div className="flex flex-col gap-2.5 rounded-md border border-sand bg-white p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Acciones por correo
              </p>
              {!confirmacionAccion ? (
                <div className="flex flex-wrap gap-2">
                  {usuario.estadoAcceso !== 'ACTIVA' && usuario.activo && (
                    <Boton
                      variante="secundario"
                      tamano="sm"
                      icono={Mail}
                      onClick={() => setConfirmacionAccion('reenviar')}
                      disabled={ocupado || !correoHabilitado}
                    >
                      Reenviar invitación
                    </Boton>
                  )}
                  {usuario.activo && (
                    <Boton
                      variante="secundario"
                      tamano="sm"
                      icono={Send}
                      onClick={() => setConfirmacionAccion('enlace')}
                      disabled={ocupado || !correoHabilitado}
                    >
                      Enviar enlace para restablecer la contraseña
                    </Boton>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-2 rounded-md border border-sand bg-panel p-3 text-sm">
                  <p className="text-ink">
                    {confirmacionAccion === 'reenviar'
                      ? `¿Reenviar la invitación por correo a ${usuario.correo}? El enlace anterior dejará de servir.`
                      : `¿Enviar un enlace para restablecer la contraseña a ${usuario.correo}?`}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Boton
                      variante="primario"
                      tamano="sm"
                      cargando={reenviarMut.isPending || enviarEnlaceMut.isPending}
                      onClick={() =>
                        confirmacionAccion === 'reenviar'
                          ? reenviarMut.mutate()
                          : enviarEnlaceMut.mutate()
                      }
                    >
                      Confirmar envío
                    </Boton>
                    <Boton
                      variante="secundario"
                      tamano="sm"
                      disabled={ocupado}
                      onClick={() => setConfirmacionAccion(null)}
                    >
                      Cancelar
                    </Boton>
                  </div>
                </div>
              )}
            </div>
          )}
        </fieldset>

        <div className="mt-2 flex flex-wrap justify-end gap-2 border-t border-sand pt-4">
          <Boton variante="secundario" onClick={onCerrar} disabled={isPending}>
            Cancelar
          </Boton>
          <Boton type="submit" variante="primario" cargando={isPending}>
            {isPending ? 'Guardando…' : esEdicion ? 'Guardar cambios' : 'Crear usuario'}
          </Boton>
        </div>
      </form>
    </Dialogo>
  );
}
