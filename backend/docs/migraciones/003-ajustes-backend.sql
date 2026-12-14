-- DEVORA · SEGUNDO PARCIAL · Migración 003 — ajustes que necesita el backend (Pamela)
-- Son los 3 cambios de la sección 9 de docs/contrato-parcial2.md sobre la migración 002 de Adriana.
-- PROPUESTA: si Adriana los incorpora directamente en su 002, este archivo deja de ser necesario.
--
-- Prerrequisitos: esquema base (docs/esquema-mysql.sql o 00_esquema_base_piloto.sql) + migración 002.
-- Seleccionar explícitamente la base destino antes de ejecutar (por ejemplo devora_piloto).
-- No incluye USE ni CREATE DATABASE para no modificar otra base por accidente.
-- Ejecutar UNA SOLA VEZ, después de un backup (MySQL hace autocommit del DDL).

-- 1. Historial de reasignaciones: quién la hizo (automática o el admin) y por qué.
ALTER TABLE asignaciones_mesa
    ADD COLUMN origen ENUM('automatica','manual') NOT NULL DEFAULT 'automatica',
    ADD COLUMN motivo VARCHAR(120) NULL;

-- 2. Cuentas del personal para el login (admin, cocina, mesero).
-- La clave SIEMPRE se guarda como hash: node scripts/hash-clave.js <clave>
CREATE TABLE usuarios_personal (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    usuario VARCHAR(60) NOT NULL,
    clave_hash VARCHAR(200) NOT NULL,
    rol ENUM('admin','cocina','mesero') NOT NULL,
    nombre VARCHAR(80) NOT NULL,
    mesero_id INT UNSIGNED NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_usuarios_personal_usuario (usuario),
    UNIQUE KEY uq_usuarios_personal_mesero (mesero_id),
    CONSTRAINT fk_usuarios_personal_mesero FOREIGN KEY (mesero_id) REFERENCES meseros(id)
) ENGINE=InnoDB;

-- 3. Hora del último cambio de cada plato (tiempos de cocina/entrega y refresco de las vistas).
-- El backend la envía en UTC en cada cambio; el DEFAULT solo cubre filas antiguas.
ALTER TABLE detalles_pedido
    ADD COLUMN actualizado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);
