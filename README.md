# Cruce de compras

Una orden admitía 120 paquetes de etiquetas. Al almacén llegaron 80 y la primera factura ya ocupaba 60. La siguiente pedía 40. Diseñé el cruce para que quien revisa F-302 vea los 20 paquetes que faltan y pueda rastrear de dónde sale esa cifra.

[Conciliar el lote](https://erickhdez616.github.io/cruce-de-compras/) · [Reglas de recepción](API.md) · [Guía de revisión](REVISION.md)

![Detalle de F-302 con la orden, la entrada y la cantidad facturada](preview.jpg)

## El paquete que cambia la decisión

La factura incluye etiquetas y cinta de papel. Apliqué una regla de asignación completa. Si falta un artículo, los demás quedan disponibles para otras facturas.

- Con **19** paquetes en E-032 quedan 39 de los 40 solicitados. La factura se mantiene en revisión.
- Con **20**, los dos renglones cuadran. Se incorporan 3,968.75 MXN al neto conciliado.
- Al reenviar E-032 se conserva el saldo. Si el mismo folio llega con otra cantidad, aparto ambas versiones y recalculo el lote.

La pantalla conserva los cambios en memoria. **Restaurar** devuelve el lote a las tres entradas originales. Al cambiar la cantidad, la nueva entrada queda pendiente de registro.

## Resultados del lote 016

Para medir el cruce generé tres órdenes, cinco artículos, tres entradas iniciales y trece registros de facturas. Los importes son netos antes de impuestos. Una conciliación identifica qué documentación está completa. La autorización de pago es un paso separado.

| Recepción | Cuadran | Con diferencias | Copias de factura | Neto que cuadra en MXN |
| --- | ---: | ---: | ---: | ---: |
| Inicial | 4 | 8 | 1 | 14,281.00 |
| Recibir 19 paquetes | 4 | 8 | 1 | 14,281.00 |
| Recibir 20 paquetes | 5 | 7 | 1 | 18,249.75 |
| Misma entrega repetida | 5 | 7 | 1 | 18,249.75 |
| Dos cantidades con el mismo folio de entrada | 4 | 8 | 1 | 14,281.00 |

El cambio de 3,968.75 MXN corresponde a 40 × 96.50 por las etiquetas más 5 × 21.75 por la cinta. Antes de la entrada quedaban 20 piezas de cinta sin asignar. Después de registrar los 20 paquetes, el saldo libre es cero paquetes y 15 piezas de cinta.

## Implementación

Separé el cálculo de la interfaz y del registro de operaciones. El [motor](docs/engine.js) coteja clave, proveedor, unidad, moneda, cantidad y precio en centavos. Los folios idénticos se cuentan una vez. Dos contenidos distintos con el mismo folio quedan aislados para revisión.

La [plantilla](src/render.js) genera la página estática. Los [cambios de estado](docs/state.js) permiten seleccionar una factura, consultar su soporte por artículo y exportar el dictamen. La [API](api/server.js) es independiente del sitio público. La [bitácora](api/ledger.js) guarda cada operación y sus decisiones en una transacción. Las [consultas SQL](api/schema.sql) verifican saldos, netos y folios antes de confirmar. Trabajé con asistencia de IA. Las reglas de conciliación se ejecutan sin intervención de un modelo.

## Verificación

Usé Node.js 22.14.0. Los primeros dos comandos no requieren dependencias externas. El segundo abre un puerto de bucle local mientras dura el recorrido.


```sh
node verify.js
node api/walkthrough.js
```

Para validar también los componentes de la interfaz, instala las dependencias de desarrollo y ejecuta el conjunto completo.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
```


La comprobación de la vista compara el HTML generado en memoria con el archivo incluido. Para actualizarlo después de modificar la plantilla, ejecuta `npm run build`.

| Comprobación | Qué observé |
| --- | --- |
| 44 comprobaciones automatizadas | Conciliación, estados de interfaz, contrato HTTP y saldos |
| 10,125 cruces contra un recuento independiente | En [verify.js](verify.js) comparé dos facturas con fichas individuales para 15 entregas posibles, 15 cantidades por factura y tres precios de la segunda |
| 160 combinaciones de cantidad y estado en la lógica de la vista | `project` comprueba el estado de F-302 y el total para 40 cantidades y cuatro estados |
| 640 combinaciones con filtro y 4,160 selecciones | En [la verificación de la vista](test/web.test.js) recorrí los cuatro filtros de cada combinación y seleccioné cada factura visible, sin abrir un navegador |
| 500 reintentos de la misma petición | La primera petición añadió una fila. Los 500 reintentos devolvieron la misma secuencia sin añadir más filas |
| Dos escrituras simultáneas con la misma versión | Una creó una entrada y la otra recibió 412 |
| Interrupción intencional al escribir las decisiones | La transacción volvió a la versión anterior y la misma clave se pudo reintentar |

Los 500 reintentos usan otro lote limpio con una entrada de 40 paquetes y 10 piezas. En el [recorrido manual y automático](API.md) entran solo 20 paquetes. El neto conciliado es el mismo. Las existencias libres son distintas y se verifican por separado.

## English summary

I built a three-way matching tool for purchase orders, receipts and invoices. Of 80 packs received, 60 were already allocated. Invoice F-302 called for another 40. The shortfall was 20 packs, and the invoice had to stay on hold until both lines were covered. A second receipt of 20 moved MXN 3,968.75 to the matched total. I generated the ledger behind these figures and included it with the code. Payment requires separate approval.
