# API local y verificación SQL

La prueba completa `node api/walkthrough.js` inicia el servicio en un puerto local libre, envía cuatro solicitudes de escritura sobre el mismo lote, valida las respuestas y apaga el proceso.

## Ejecución manual

```sh
node api/server.js
```

Por defecto escucha en `127.0.0.1:8817` y usa una base en memoria. Para conservar las pruebas en un archivo de práctica fuera del sitio, pasa como argumento la ruta de un archivo nuevo en una carpeta local. No uses una base existente de otro sistema.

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

El primer registro devuelve 201. El mismo contenido con la misma clave devuelve 200 aunque la versión original ya sea antigua. La respuesta diferencia el número `seq` del registro original y la versión actual del lote. Para ver el estado de la conciliación en ese momento se vuelve a usar `GET`.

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

Las facturas incluyen `currency` con tres letras, `net` y `price` por renglón en centavos. Los recibos no admiten precios. Cada documento contiene de uno a 40 renglones y cada renglón admite entre una y 100,000 unidades enteras. El catálogo requiere claves únicas por orden y precios enteros entre 1 y 10,000,000 de centavos. El ejemplo usa MXN. Una etiqueta de tres letras no valida por sí sola una moneda oficial.

## Verificación independiente de la proyección

Con la base de ensayo abierta en un lector de SQLite se pueden ejecutar estas consultas.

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

La vista `problems` debe estar vacía. La decisión de cada fila se recalcula sobre los originales y se compara con la proyección. Un fallo al escribir la vista materializada de decisiones revierte también el documento entrante.

Este servidor es una práctica local sin autenticación. El filtro de origen reduce llamadas accidentales desde un navegador y no restringe a otros procesos de la misma computadora. No lo publiques, no lo conectes a un sistema comercial y no uses documentos reales. Una implantación requeriría control de acceso, auditoría de modificaciones por usuario, gestión de correcciones y respaldo de la base.
