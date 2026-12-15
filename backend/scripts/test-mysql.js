// Corre las pruebas de la API contra MySQL real (base devora_test, ver scripts/crear-base-prueba.js).
import { spawnSync } from 'node:child_process';

const archivos = ['tests/repositorios.contrato.test.js', 'tests/api.test.js', 'tests/cocina.test.js',
  'tests/sesiones.test.js', 'tests/auth.test.js', 'tests/mesero.test.js', 'tests/fallos.test.js'];
const resultado = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=spec', ...archivos], {
  stdio: 'inherit',
  env: { ...process.env, DEVORA_TEST_DB: 'mysql', DATA_SOURCE: 'mysql', DB_NAME: process.env.DEVORA_TEST_DB_NAME || 'devora_test' },
});
process.exit(resultado.status ?? 1);
