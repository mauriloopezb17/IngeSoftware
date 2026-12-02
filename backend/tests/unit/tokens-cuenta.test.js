import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockModelo = vi.hoisted(() => ({
  anularActivos: vi.fn(),
  borrarVencidosAntiguos: vi.fn(),
  insertar: vi.fn(),
  buscarActivoPorHuella: vi.fn(),
  consumirPorHuella: vi.fn(),
  buscarCodigoActivoParaActualizar: vi.fn(),
  marcarUsadoPorId: vi.fn(),
  registrarIntentoFallidoCodigo: vi.fn(),
}));

vi.mock('../../src/config/entorno.js', () => ({
  obtenerEntorno: () => ({ jwt: { secreto: 'secreto-de-prueba-0123456789abcdef' } }),
}));

vi.mock('../../src/db/index.js', () => ({
  transaccion: (fn) => fn({ consultar: vi.fn() }),
}));

vi.mock('../../src/models/tokensCuenta.model.js', () => mockModelo);

const {
  MAXIMO_INTENTOS_CODIGO,
  PROPOSITOS_TOKEN,
  consumirEnlace,
  crearCodigo,
  crearEnlace,
  validarEnlace,
  verificarCodigo,
} = await import('../../src/services/tokensCuenta.service.js');

describe('tokensCuenta.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('crea un enlace guardando solo la huella SHA-256 y anulando los anteriores', async () => {
    const valor = await crearEnlace(7, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA, 1800);

    expect(valor).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(mockModelo.anularActivos).toHaveBeenCalledWith(
      7,
      'RECUPERAR_CONTRASENA',
      expect.any(Object),
    );
    expect(mockModelo.borrarVencidosAntiguos).toHaveBeenCalledTimes(1);
    const [datosInsertados] = mockModelo.insertar.mock.calls[0];
    expect(datosInsertados.huella).toMatch(/^[0-9a-f]{64}$/);
    expect(datosInsertados.huella).not.toBe(valor);
  });

  it('rechaza valores vacíos o no válidos en validarEnlace, consumirEnlace y verificarCodigo', async () => {
    expect(await validarEnlace('', PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA)).toBe(false);
    expect(await consumirEnlace(null, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA)).toBeNull();
    expect(await verificarCodigo(1, PROPOSITOS_TOKEN.CODIGO_INICIO_SESION, '12345')).toBe(false);
    expect(await verificarCodigo(1, PROPOSITOS_TOKEN.CODIGO_INICIO_SESION, 'abcdef')).toBe(false);
    expect(mockModelo.buscarActivoPorHuella).not.toHaveBeenCalled();
  });

  it('crea un código de 6 dígitos con HMAC-SHA256 y lo verifica en tiempo constante', async () => {
    const codigo = await crearCodigo(3, PROPOSITOS_TOKEN.CODIGO_INICIO_SESION, 600);
    expect(codigo).toMatch(/^\d{6}$/);

    const [{ huella }] = mockModelo.insertar.mock.calls[0];
    mockModelo.buscarCodigoActivoParaActualizar.mockResolvedValueOnce({
      id: 10,
      huella,
      intentos: 0,
    });

    expect(await verificarCodigo(3, PROPOSITOS_TOKEN.CODIGO_INICIO_SESION, codigo)).toBe(true);
    expect(mockModelo.marcarUsadoPorId).toHaveBeenCalledWith(10, expect.any(Object));
  });

  it('incrementa intentos cuando el código no coincide', async () => {
    const codigo = await crearCodigo(3, PROPOSITOS_TOKEN.CODIGO_INICIO_SESION, 600);
    const otro = codigo === '000000' ? '000001' : '000000';
    const [{ huella }] = mockModelo.insertar.mock.calls[0];
    mockModelo.buscarCodigoActivoParaActualizar.mockResolvedValueOnce({
      id: 11,
      huella,
      intentos: 2,
    });

    expect(await verificarCodigo(3, PROPOSITOS_TOKEN.CODIGO_INICIO_SESION, otro)).toBe(false);
    expect(mockModelo.registrarIntentoFallidoCodigo).toHaveBeenCalledWith(
      11,
      MAXIMO_INTENTOS_CODIGO,
      expect.any(Object),
    );
  });
});
