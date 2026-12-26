# API local y verificación SQL

Desde la raíz del proyecto, ejecuta `node api/walkthrough.js` para ver el recorrido completo. Abre un lote en memoria en un puerto local libre y se cierra al terminar. Usa la misma entrada que la solicitud manual y el panel en **Sumar entrada** con 20 paquetes. Se verifica el importe y el saldo de cada artículo de OC-421.

Las cuatro escrituras mantienen la versión inicial 16 para verificar los controles. La primera crea el registro 17 (201). Su repetición devuelve el mismo registro (200). Una clave nueva con versión antigua se rechaza (412). Cambiar a 21 paquetes y repetir la clave inicial provoca un conflicto de contenido (409). Solo se incorporan los 20 paquetes originales.

## Ejecución manual

Para reproducir la entrada desde cero, abre una nueva sesión. En una primera terminal inicia el servidor y déjalo abierto.

```sh
node api/server.js
```

Por defecto escucha en `127.0.0.1:8817` y usa una base en memoria. Si quieres consultar SQL desde otro proceso, indica al arrancar la ruta de una base nueva fuera del sitio como primer argumento de `node api/server.js`. Una base en memoria solo vive en el proceso que la creó. Genera documentos específicos para el cruce y conserva fuera del sitio los documentos privados.

En una segunda terminal compatible con la sintaxis de una consola POSIX y con `curl` disponible, lee el estado inicial. En otros entornos el recorrido automático permite verificar la misma secuencia.

```sh
curl -i http://127.0.0.1:8817/v1/batch
```

La primera lectura contiene `ETag: "16"`. Copia el valor de la respuesta. Una base que ya tiene historial tendrá otra versión. El recurso admite solicitudes JSON de hasta 32,768 bytes. En una terminal compatible con la sintaxis siguiente, registra una entrega.

```sh
curl -i http://127.0.0.1:8817/v1/batch \
  -H 'Content-Type: application/json' \
  -H 'If-Match: "16"' \
  -H 'Idempotency-Key: ensayo1' \
  --data '{"kind":"receipt","vendor":"PV-03","ref":"E-032","po":"OC-421","lines":[{"sku":"ET-11","unit":"PAQ","qty":20}]}'
```

El primer registro devuelve 201. El mismo contenido con la misma clave devuelve 200 aunque la versión original ya sea antigua. La respuesta diferencia el número `seq` del registro original y la versión actual del lote. Repite el primer comando `curl` para consultar el nuevo estado. Al terminar, detén el servidor en la primera terminal con Ctrl+C.

| Situación | Estado |
| --- | ---: |
| Falta la versión exigida para escribir | 428 |
| Versión desactualizada para una clave nueva | 412 |
| Clave de petición reutilizada con otro cuerpo | 409 |
| El lote alcanzó el límite de 5,000 registros | 409 |
| JSON ilegible o clave mal formada | 400 |
| Origen de navegador o destino ajeno al servidor local | 403 |
| Cuerpo demasiado grande | 413 |
| Tipo de contenido diferente de JSON | 415 |
| Campos faltantes o sobrantes, precio o cantidad inválidos | 422 |

## Dos identidades distintas

La clave de la petición resuelve los reintentos de transporte. El conjunto tipo de documento, proveedor y folio resuelve la identidad dentro del lote. Si la misma factura llega en dos peticiones distintas, las dos quedan registradas. Solo la primera copia idéntica se toma en cuenta. Si aparece una versión distinta bajo el mismo conjunto, todas se apartan. El orden de las claves JSON se normaliza. Cambiar el orden de renglones supone otra versión.

En una factura, `currency` y `net` aparecen una sola vez en el encabezado. `currency` contiene tres letras. `net` es el neto completo en centavos. Cada renglón lleva `price`, el precio unitario en centavos. En F-302, `net` vale 396875 porque las dos líneas suman 40 × 9650 más 5 × 2175. Los recibos admiten solo clave, unidad y cantidad en cada renglón. Cada documento contiene de uno a 40 renglones y cada renglón admite entre una y 100,000 unidades enteras. El catálogo requiere claves únicas por orden y precios enteros entre 1 y 10,000,000 de centavos. El lote usa MXN. Una etiqueta de tres letras no valida por sí sola una moneda oficial.

## Verificación independiente de la proyección

Para verificar saldos sin mantener una base persistente, ejecuta `node --test --test-name-pattern=SQL test/api.test.js`. El cálculo compara tres lotes independientes. Si estás usando un archivo de trabajo, estas mismas consultas se pueden ejecutar en un lector de SQLite.

```sql
SELECT po, sku, ordered, received, allocated, received - allocated AS unassigned
FROM balances ORDER BY po, sku;

SELECT check_name, evidence FROM problems;

SELECT d.seq, d.ref, j.status, j.reasons
FROM documents AS d
JOIN decisions AS j USING(seq)
WHERE j.status='hold'
ORDER BY d.seq;
```

La última columna de la primera consulta muestra las unidades recibidas que aún no respaldan una factura. Cada fila de la tabla siguiente parte del lote inicial.

| Entrada E-032 en OC-421 | ET-11 libres | CT-08 libres | Neto conciliado MXN |
|---|---:|---:|---:|
| Sin entrada adicional | 20 | 20 | 14,281.00 |
| 19 ET-11 | 39 | 20 | 14,281.00 |
| 20 ET-11, panel y recorrido HTTP | 0 | 15 | 18,249.75 |
| 40 ET-11 y 10 CT-08, serie de 500 reintentos | 20 | 25 | 18,249.75 |

Las últimas dos entregas respaldan las mismas facturas. La segunda deja más unidades libres. Son ensayos separados del mismo folio. Registrarlos juntos con claves nuevas produciría una colisión.

La vista `problems` debe estar vacía. La decisión de cada fila se recalcula sobre los originales y se compara con la proyección. Un fallo al escribir la vista materializada de decisiones revierte también el documento entrante.

El servidor solo admite conexiones de bucle local y carece de autenticación. El filtro de origen reduce llamadas accidentales desde un navegador y no restringe a otros procesos de la misma computadora. No lo publiques, no lo conectes a un sistema comercial y no uses documentos reales. Una implantación requeriría control de acceso, auditoría de modificaciones por usuario, gestión de correcciones y respaldo de la base.
