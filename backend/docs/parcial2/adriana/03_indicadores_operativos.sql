-- DEVORA · INDICADORES OPERATIVOS PROPUESTOS (NO RESULTADOS REALES)
-- SQL de solo lectura, para exportar resultados verificables después del piloto.
SELECT DATABASE() AS base_consultada;

-- Cantidad de pedidos y líneas según su estado (no refleja por sí solo satisfacción).
SELECT p.estado AS estado_pedido, COUNT(DISTINCT p.id) AS pedidos,
       COUNT(dp.id) AS lineas_plato
FROM pedidos p LEFT JOIN detalles_pedido dp ON dp.pedido_id = p.id
GROUP BY p.estado ORDER BY estado_pedido;

-- Tiempo hasta listo y hasta entregado, únicamente si existen fechas.
SELECT p.id AS pedido_id, p.mesa_id, dp.id AS detalle_id, dp.nombre_producto,
       p.creado_en, dp.listo_en, dp.entregado_en,
       CASE WHEN dp.listo_en IS NOT NULL
           THEN ROUND(TIMESTAMPDIFF(SECOND,p.creado_en,dp.listo_en)/60,2) END AS min_hasta_listo,
       CASE WHEN dp.entregado_en IS NOT NULL
           THEN ROUND(TIMESTAMPDIFF(SECOND,p.creado_en,dp.entregado_en)/60,2) END AS min_hasta_entrega
FROM pedidos p JOIN detalles_pedido dp ON dp.pedido_id = p.id
ORDER BY p.id, dp.id;

-- Asignación y cobertura de sesiones completas.
SELECT s.id AS sesion_id, s.mesa_id, s.estado, s.confirmada_completa_en,
       a.mesero_id, a.asignada_en,
       CASE WHEN a.asignada_en IS NOT NULL AND s.confirmada_completa_en IS NOT NULL
          THEN TIMESTAMPDIFF(SECOND,s.confirmada_completa_en,a.asignada_en) END AS segundos_hasta_asignacion
FROM sesiones_mesa s
LEFT JOIN asignaciones_mesa a ON a.sesion_id = s.id AND a.estado = 'activa'
ORDER BY s.id;
