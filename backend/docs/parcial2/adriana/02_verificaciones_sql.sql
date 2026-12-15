-- DEVORA · VERIFICACIONES DE SOLO LECTURA · ADRIANA
-- Selecciona devora_piloto (o la base autorizada) antes de ejecutar.
-- CERO FILAS en consultas de anomalías = no hay anomalías de ese tipo en los datos consultados.
-- Una cola vacía NO significa que el backend de cocina esté probado; puede no haber pedidos.
SELECT DATABASE() AS base_consultada;

-- 1. Conteo general (los resultados no son evidencia del piloto por sí solos).
SELECT
  (SELECT COUNT(*) FROM mesas) AS mesas,
  (SELECT COUNT(*) FROM sesiones_mesa) AS sesiones,
  (SELECT COUNT(*) FROM meseros) AS meseros,
  (SELECT COUNT(*) FROM asignaciones_mesa) AS asignaciones,
  (SELECT COUNT(*) FROM comensales) AS comensales,
  (SELECT COUNT(*) FROM pedidos) AS pedidos,
  (SELECT COUNT(*) FROM detalles_pedido) AS detalles;

-- 2. Desajustes de totales: devolver 0 filas es lo deseable.
SELECT p.id AS pedido_id, p.total AS total_guardado,
       COALESCE(SUM(dp.subtotal),0) AS total_calculado
FROM pedidos p
LEFT JOIN detalles_pedido dp ON dp.pedido_id = p.id
GROUP BY p.id,p.total
HAVING ABS(total_guardado - total_calculado) > 0.001;

-- 3. Sesiones activas por mesa: no debe existir más de una.
SELECT mesa_id, COUNT(*) AS activas
FROM sesiones_mesa WHERE estado <> 'cerrada'
GROUP BY mesa_id HAVING COUNT(*) > 1;

-- 4. Asignación activa por sesión: no debe existir más de una.
SELECT sesion_id, COUNT(*) AS activas
FROM asignaciones_mesa WHERE estado = 'activa'
GROUP BY sesion_id HAVING COUNT(*) > 1;

-- 5. Asignaciones activas indebidas sobre sesiones cerradas o sin confirmar.
SELECT a.id AS asignacion_id, s.mesa_id, s.estado AS sesion_estado
FROM asignaciones_mesa a
JOIN sesiones_mesa s ON s.id = a.sesion_id
WHERE a.estado = 'activa' AND s.estado NOT IN ('completa','en_servicio');

-- 6. Comensales y pedidos con sesión perteneciente a otra mesa (anomalía).
SELECT 'comensal' AS tipo, c.id AS registro, c.mesa_id, s.mesa_id AS mesa_sesion
FROM comensales c JOIN sesiones_mesa s ON s.id = c.sesion_id
WHERE c.mesa_id <> s.mesa_id
UNION ALL
SELECT 'pedido',p.id,p.mesa_id,s.mesa_id
FROM pedidos p JOIN sesiones_mesa s ON s.id = p.sesion_id
WHERE p.mesa_id <> s.mesa_id;

-- 7. Pedidos asociados a otra sesión distinta de la del comensal.
SELECT p.id AS pedido_id, p.sesion_id AS sesion_pedido, c.sesion_id AS sesion_comensal
FROM pedidos p JOIN comensales c ON c.id = p.comensal_id
WHERE p.sesion_id IS NOT NULL AND c.sesion_id IS NOT NULL
AND p.sesion_id <> c.sesion_id;

-- 8. Cola útil para cocina: prioridad por plato, cantidad y antigüedad; mesa secundaria.
SELECT dp.producto_id, dp.nombre_producto AS plato,
       SUM(dp.cantidad) AS cantidad_pendiente,
       COUNT(*) AS lineas_pendientes,
       MIN(p.creado_en) AS pedido_mas_antiguo,
       TIMESTAMPDIFF(MINUTE, MIN(p.creado_en), UTC_TIMESTAMP(3)) AS minutos_espera
FROM detalles_pedido dp JOIN pedidos p ON p.id = dp.pedido_id
WHERE dp.estado_preparacion IN ('pendiente','en_preparacion')
  AND p.estado <> 'cancelado'
GROUP BY dp.producto_id, dp.nombre_producto
ORDER BY pedido_mas_antiguo ASC, cantidad_pendiente DESC;

-- 9. Trazabilidad ampliada: la cocina debe conservar ID de línea y mesa.
SELECT dp.id AS detalle_id, dp.nombre_producto AS plato, dp.cantidad,
       dp.estado_preparacion, p.id AS pedido_id, p.mesa_id, p.comensal_id,
       p.creado_en
FROM detalles_pedido dp JOIN pedidos p ON p.id = dp.pedido_id
WHERE dp.estado_preparacion IN ('pendiente','en_preparacion','listo')
ORDER BY p.creado_en, dp.id;

-- 10. Platos listos pendientes de recogida para el mesero asignado.
SELECT a.mesero_id, s.mesa_id, p.id AS pedido_id, dp.id AS detalle_id,
       dp.nombre_producto, dp.cantidad, dp.listo_en
FROM detalles_pedido dp
JOIN pedidos p ON p.id = dp.pedido_id
JOIN sesiones_mesa s ON s.id = p.sesion_id
JOIN asignaciones_mesa a ON a.sesion_id = s.id AND a.estado = 'activa'
WHERE dp.estado_preparacion = 'listo'
ORDER BY dp.listo_en, s.mesa_id;

-- 11. Consumo individual y modalidad declarada (NO es liquidación bancaria).
SELECT c.id AS comensal_id, c.mesa_id, c.nombre,
       c.modalidad_pago, c.pago_demo_estado,
       COALESCE(SUM(CASE WHEN p.estado <> 'cancelado' THEN p.total ELSE 0 END),0) AS consumo_bs
FROM comensales c LEFT JOIN pedidos p ON p.comensal_id = c.id
GROUP BY c.id,c.mesa_id,c.nombre,c.modalidad_pago,c.pago_demo_estado
ORDER BY c.mesa_id,c.nombre;

-- 12. Incoherencias de fechas de preparación/entrega.
SELECT id AS detalle_id, estado_preparacion, preparacion_iniciada_en,
       listo_en, recogido_en, entregado_en
FROM detalles_pedido
WHERE (listo_en IS NOT NULL AND preparacion_iniciada_en IS NOT NULL AND listo_en < preparacion_iniciada_en)
   OR (recogido_en IS NOT NULL AND listo_en IS NOT NULL AND recogido_en < listo_en)
   OR (entregado_en IS NOT NULL AND recogido_en IS NOT NULL AND entregado_en < recogido_en);
