# Cruce de compras

Desarrollé un laboratorio que ayuda a una persona de almacén y a otra de administración a responder la misma pregunta. ¿Cuánto de una factura tiene respaldo en lo pedido y en lo que ya entró al almacén?

[**Abrir el lote interactivo**](https://erickhdez616.github.io/cruce-de-compras/) · [Contrato de la API y consultas SQL](API.md) · [Guía de revisión](REVISION.md)

![Facturas, evidencia por artículo y simulador de una entrega sobre el mismo lote](preview.jpg)

## Un problema que se puede reproducir

La orden OC-421 incluye 120 paquetes de etiquetas. Han llegado 80, y la primera factura ya ocupa 60. F-302 pide otros 40 paquetes. A simple vista, el pedido alcanza. Si descuento las asignaciones anteriores, faltan 20.

1. Mueve el control a **19** y pulsa **Sumar entrada**. Todavía falta un paquete. Una diferencia en un renglón detiene toda la factura.
2. Cambia a **20** y vuelve a sumar. Se concilian los dos renglones y el neto que cuadra aumenta en 3,968.75 MXN.
3. **Repetir folio** simula una copia idéntica. El saldo queda igual.
4. **Cambiar cantidad con el mismo folio** agrega una versión incompatible. El lote se recalcula sin contar ninguna de las dos entradas y reaparece el faltante. Descarga la revisión en JSON para inspeccionar los datos.

Cada botón representa un escenario alternativo. Cambiar la cantidad restaura el lote original antes de la siguiente prueba. La página pública funciona en memoria, sin claves ni solicitudes externas.

## Resultados de mi simulación

Armé tres órdenes ficticias con cinco artículos, tres entradas iniciales y trece registros de facturas, incluidos duplicados y colisiones. Todos los importes son netos antes de impuestos.

| Escenario | Cuadran | Con diferencias | Copias de factura | Neto que cuadra en MXN |
| --- | ---: | ---: | ---: | ---: |
| Inicial | 4 | 8 | 1 | 14,281.00 |
| Recibir 19 paquetes | 4 | 8 | 1 | 14,281.00 |
| Recibir 20 paquetes | 5 | 7 | 1 | 18,249.75 |
| Misma entrega repetida | 5 | 7 | 1 | 18,249.75 |
| Dos cantidades con el mismo folio de entrada | 4 | 8 | 1 | 14,281.00 |

Los importes describen qué documentos pasan a revisión final. Sin pagos, ahorros supuestos, facturación fiscal o información de clientes. Desarrollé el ejercicio con asistencia de IA. Las reglas contables de la práctica son explícitas y el resultado no depende de un modelo.

## Qué construí

- **Interfaz de revisión.** Creé componentes reutilizables en React y generé la estructura HTML con `renderToStaticMarkup` en [src/render.js](src/render.js). Los filtros, saldos y cambios de escenario se ejecutan en JavaScript del navegador mediante [transiciones puras](docs/state.js) y [eventos de interfaz](docs/ui.js). El sitio no necesita cargar React para interactuar.
- **Motor común.** [engine.js](docs/engine.js) valida el esquema, separa copias y colisiones, agrupa cantidades por artículo y exige coincidencia de precio en centavos. Los renglones de una factura se asignan juntos. Un documento en espera no ocupa saldos. Las asignaciones provisionales pueden cambiar al volver a calcular el lote.
- **Servicio local.** La [API HTTP](api/server.js) usa una clave por petición y una versión por lote. La [bitácora SQLite](api/ledger.js) envuelve cada registro y sus decisiones en una sola transacción. Consultas [SQL](api/schema.sql) verifican saldos, netos y folios antes de confirmar.
- **Separación de funciones.** La web pública y la API local comparten el motor y los ejemplos. La primera no se conecta a la segunda. La API existe para probar entradas reales por HTTP local con documentos sintéticos.

## Repetir las pruebas

Probado con Node.js 22.14.0. En esta versión `node:sqlite` muestra un aviso experimental. El navegador solo necesita los archivos ya publicados en `docs`. Las dependencias de desarrollo sirven para generar HTML y ejecutar sus pruebas.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm test
npm run verify
node api/walkthrough.js
```

Para servir la página localmente con Python 3, usa `python -m http.server 8000 --bind 127.0.0.1 --directory docs` y abre `http://127.0.0.1:8000/`.

| Comprobación | Qué observé |
| --- | --- |
| 40 pruebas automatizadas | Validación, interfaz, transacciones, concurrencia, persistencia y errores HTTP |
| 10,125 cruces con un segundo modelo | Comparé la capacidad disponible contra fichas individuales que representan existencias |
| 160 escenarios de pantalla | Barrí las 40 cantidades en cuatro estados, incluida la frontera de 19 a 20 |
| 500 reintentos de la misma petición | Un solo registro agregado al lote |
| Dos escrituras simultáneas con la misma versión | Una creó una entrada y la otra recibió 412 |
| Fallo simulado al escribir las decisiones | La transacción volvió a la versión anterior y la misma clave se pudo reintentar |

Al revisar la pantalla corregí una barra que se veía parcialmente llena cuando sobraban unidades. Ahora expresa la proporción cubierta de lo solicitado. La prueba usa 20 unidades libres frente a cinco solicitadas y debe mostrar cobertura completa.

## English summary

I built a three-way matching exercise for purchase orders, receipts and invoices. A reviewer can inspect five inventory balances, simulate a partial delivery, detect duplicate documents and download the evidence. I used React for static page generation, native JavaScript for interactions, and a separate local HTTP service with SQLite and explicit transaction checks. All records are synthetic. Results remain provisional and require human review.
