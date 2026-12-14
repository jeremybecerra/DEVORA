# DEVORA — Validación inicial del segundo parcial

## Responsable

Alejandra Sejas

## Fecha

13 de diciembre de 2026.

## Rama de trabajo

feature/parcial2-comensal-mesero

## Objetivo

Verificar el funcionamiento del frontend del comensal y su
compatibilidad inicial con los avances del backend antes de
incorporar las funcionalidades del segundo parcial.

## Actividades realizadas

- Clonación y actualización del repositorio grupal.
- Creación de la rama individual de trabajo.
- Incorporación de los avances del backend de Pamela.
- Revisión del contrato API del segundo parcial.
- Revisión de la arquitectura modular del frontend.
- Instalación de dependencias del backend.
- Ejecución de pruebas automatizadas.
- Inicio del servidor utilizando datos en memoria.
- Verificación de la carga de la interfaz del comensal.

## Resultados del backend

| Indicador | Resultado |
|---|---:|
| Pruebas totales | 107 |
| Pruebas aprobadas | 106 |
| Pruebas fallidas | 0 |
| Pruebas omitidas | 1 |

## Resultados del frontend

| Indicador | Resultado |
|---|---:|
| Pruebas totales | 24 |
| Pruebas aprobadas | 24 |
| Pruebas fallidas | 0 |
| Pruebas omitidas | 0 |

## Arquitectura existente

Se conservarán los patrones MVC, Strategy, Factory y Repository,
manteniendo la separación entre presentación, dominio e
infraestructura.

## Próximas actividades

- Adaptar la autenticación del comensal mediante tokens.
- Incorporar la consulta de cuentas individuales.
- Registrar la modalidad prevista de pago.
- Mostrar los estados de preparación de los platos.
- Desarrollar la nueva vista del mesero.
- Implementar pruebas funcionales y de usabilidad.

## Limitaciones actuales

El backend se encuentra operando con datos en memoria.
La integración definitiva con MySQL depende de las migraciones
y ajustes coordinados entre Adriana y Pamela.

La carga inicial de la interfaz fue verificada. El recorrido
completo del comensal y las nuevas funcionalidades todavía
requieren pruebas de integración.