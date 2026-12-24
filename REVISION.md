# Prueba de aceptación para almacén y administración

**Objetivo.** Distinguir una entrega pendiente de un error de precio o de un reenvío. Reservaría diez minutos con una persona que reciba mercancía y otra que revise documentos.

| Prueba | Pregunta que haría | Evidencia esperada |
| --- | --- | --- |
| F-302 | ¿Por qué no alcanza si la orden dice 120? | Restar los 60 asignados a los 80 recibidos |
| F-303 | ¿Una diferencia de un centavo importa? | 96.51 por paquete frente a 96.50. El encabezado es aritméticamente coherente y la política estricta lo detiene |
| F-301, fila 7 | ¿Puedo sumarla otra vez? | La fila 4 ya registra lo mismo |
| F-406 | ¿Cuántas piezas hay en una caja? | La orden no aporta conversión. Pedir equivalencia |
| F-407 | ¿Cuadra el neto sin impuestos? | Las líneas suman 237.50, frente al encabezado de 236.90 |
| F-512 | ¿Cuál de los dos folios uso? | Aislar las dos versiones y pedir aclaración |
| E-032 con dos versiones | ¿Qué ocurre con una factura ya conciliada en el ejercicio? | Cambia la evidencia de entrada y se recalcula todo el lote |

## Límites de la política

Elegí precios estrictos e importes netos enteros. Todas las entradas se procesan antes de las facturas, incluso si el recibo llegó más tarde. Entre facturas se conserva el orden de registro. Se acepta o aparta un documento completo. La cantidad asignada describe respaldo documental, no consumo físico de inventario.

No incluí impuestos, flete, descuentos, conversiones entre empaques, cancelaciones fiscales, devoluciones, notas de crédito ni abonos. El sistema permite agregar evidencia y mostrar un nuevo resultado provisional. Corregir una colisión exige investigar y reconstruir un lote depurado. No hay un botón que elimine la versión problemática.

Antes de probar con información autorizada, pediría al negocio ejemplos anonimizados y una solución manual de referencia. Mediría cuántas diferencias se omitieron, cuántos documentos correctos se apartaron, qué tomó más tiempo y qué política cambiaría el resultado. Una discrepancia monetaria que pase inadvertida sería motivo para detener la prueba y revisar el motor con la persona responsable.
