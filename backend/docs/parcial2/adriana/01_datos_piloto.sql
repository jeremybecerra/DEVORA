-- DEVORA · SEGUNDO PARCIAL · DATOS INICIALES PARA devora_piloto (ADRIANA)
-- Ejecutar después de esquema base + migración 002 + migración 003 de Pamela.
-- Las mesas y el menú se siembran en 00_esquema_base_piloto.sql.
-- NO insertar sesiones: el backend las crea al registrar al primer comensal de una mesa.
-- No incluye cuentas ni contraseñas del personal. Esas se generan con npm run db:cuentas.
USE devora_piloto;

INSERT INTO meseros (id, nombre, activo) VALUES
  (1001, 'Mesero Piloto A', 1),
  (1002, 'Mesero Piloto B', 1),
  (1003, 'Mesero Piloto C', 1)
AS nuevo
ON DUPLICATE KEY UPDATE
  nombre = nuevo.nombre,
  activo = nuevo.activo;

-- Solo consultas: verificaciones rápidas sin alterar sesiones.
SELECT id, nombre, estado, capacidad FROM mesas ORDER BY id;
SELECT id, nombre, activo FROM meseros ORDER BY id;
SELECT COUNT(*) AS sesiones_activas_iniciales FROM sesiones_mesa WHERE estado <> 'cerrada';
-- Una base nueva debe devolver 0 en sesiones_activas_iniciales.
