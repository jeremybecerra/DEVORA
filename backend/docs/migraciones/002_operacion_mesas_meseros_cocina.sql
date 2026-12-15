-- DEVORA · SEGUNDO PARCIAL · MIGRACIÓN 002 (ADRIANA)
-- Base de la migración usada por Pamela para su prueba de MySQL, mantener separada de su 003.
-- Orden obligatorio: 00_esquema_base_piloto.sql -> 002 -> 003-ajustes-backend.sql -> 01_datos_piloto.sql.
-- Prerrequisito: esquema compatible con backend/docs/esquema-mysql.sql.
-- Seleccionar explícitamente la base destino antes de ejecutar (por ejemplo devora_piloto).
-- No incluye CREATE DATABASE ni USE: seleccionar devora_piloto explícitamente en Workbench.
-- Ejecutar UNA SOLA VEZ, después de un backup; MySQL hace autocommit de DDL.
-- No equivale a implementar los endpoints ni la asignación automática en el backend.

-- 1. Capacidad máxima de la mesa (snapshot de capacidad en sesiones_mesa).
ALTER TABLE mesas
    ADD COLUMN capacidad SMALLINT UNSIGNED NOT NULL DEFAULT 4,
    ADD CONSTRAINT chk_mesas_capacidad CHECK (capacidad BETWEEN 1 AND 30);

-- 2. Personal de atención (la autenticación/autorización se resuelve en backend).
CREATE TABLE meseros (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    nombre VARCHAR(80) NOT NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id)
) ENGINE=InnoDB;

-- 3. Una sesión abierta por mesa; la clave única generada admite sesiones históricas cerradas.
CREATE TABLE sesiones_mesa (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    mesa_id VARCHAR(20) NOT NULL,
    capacidad SMALLINT UNSIGNED NOT NULL,
    estado ENUM('formando','completa','en_servicio','cerrada') NOT NULL DEFAULT 'formando',
    confirmada_completa_en DATETIME(3) NULL,
    creada_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    cerrada_en DATETIME(3) NULL,
    mesa_activa VARCHAR(20) GENERATED ALWAYS AS (
       CASE WHEN estado <> 'cerrada' THEN mesa_id ELSE NULL END
    ) STORED,
    PRIMARY KEY (id),
    UNIQUE KEY uq_sesion_activa_por_mesa (mesa_activa),
    KEY idx_sesion_mesa_estado (mesa_id, estado),
    CONSTRAINT fk_sesion_mesa FOREIGN KEY (mesa_id) REFERENCES mesas(id),
    CONSTRAINT chk_sesion_capacidad CHECK (capacidad BETWEEN 1 AND 30)
) ENGINE=InnoDB;

-- 4. Un solo mesero asignado activamente por sesión.
-- Al reasignar, el backend debe cerrar la asignación anterior y abrir otra en UNA transacción.
CREATE TABLE asignaciones_mesa (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    sesion_id BIGINT UNSIGNED NOT NULL,
    mesero_id INT UNSIGNED NOT NULL,
    estado ENUM('activa','finalizada') NOT NULL DEFAULT 'activa',
    asignada_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    finalizada_en DATETIME(3) NULL,
    sesion_asignada BIGINT UNSIGNED GENERATED ALWAYS AS (
       CASE WHEN estado = 'activa' THEN sesion_id ELSE NULL END
    ) STORED,
    PRIMARY KEY (id),
    UNIQUE KEY uq_asignacion_activa_por_sesion (sesion_asignada),
    KEY idx_asignaciones_mesero_estado (mesero_id, estado),
    CONSTRAINT fk_asignaciones_sesion FOREIGN KEY (sesion_id) REFERENCES sesiones_mesa(id),
    CONSTRAINT fk_asignaciones_mesero FOREIGN KEY (mesero_id) REFERENCES meseros(id)
) ENGINE=InnoDB;

-- 5. Asociar datos nuevos a una sesión sin romper los registros del primer parcial.
-- Se dejan NULL para registros históricos y compatibilidad temporal; Pamela deberá
-- validar desde backend que pedidos.sesion_id corresponda a comensales.sesion_id.
ALTER TABLE comensales
    ADD COLUMN sesion_id BIGINT UNSIGNED NULL,
    ADD COLUMN modalidad_pago ENUM('sin_definir','efectivo','qr_simulado') NOT NULL DEFAULT 'sin_definir',
    ADD COLUMN pago_demo_estado ENUM('pendiente','registrado_demo') NOT NULL DEFAULT 'pendiente',
    ADD COLUMN pago_demo_en DATETIME(3) NULL,
    ADD KEY idx_comensales_sesion (sesion_id),
    ADD CONSTRAINT fk_comensales_sesion FOREIGN KEY (sesion_id) REFERENCES sesiones_mesa(id);

ALTER TABLE pedidos
    ADD COLUMN sesion_id BIGINT UNSIGNED NULL,
    ADD KEY idx_pedidos_sesion (sesion_id, creado_en),
    ADD CONSTRAINT fk_pedidos_sesion FOREIGN KEY (sesion_id) REFERENCES sesiones_mesa(id);

-- 6. Preparación por plato (detalle): la cola se deriva de pedidos+detalles_pedido.
-- El pedido sigue guardándose con el INSERT transaccional original de Pamela.
ALTER TABLE detalles_pedido
    ADD COLUMN estado_preparacion ENUM('pendiente','en_preparacion','listo','recogido','entregado','cancelado') NOT NULL DEFAULT 'pendiente',
    ADD COLUMN preparacion_iniciada_en DATETIME(3) NULL,
    ADD COLUMN listo_en DATETIME(3) NULL,
    ADD COLUMN recogido_en DATETIME(3) NULL,
    ADD COLUMN entregado_en DATETIME(3) NULL,
    ADD KEY idx_detalles_preparacion (estado_preparacion, pedido_id);

-- Reglas que deben estar en el backend, NO en esta migración:
-- - Disparar mesa completa por capacidad o confirmación autorizada.
-- - Seleccionar mesero disponible y evitar asignaciones duplicadas con transacción.
-- - Permisos por rol, transiciones válidas y tiempos de preparación/entrega.
-- - Propagar estado general del pedido sin contradicciones.
-- - Evitar que el mesero marque cobros reales; modalidad es sólo declarativa/demo.
