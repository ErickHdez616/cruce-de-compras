PRAGMA foreign_keys=ON;
PRAGMA busy_timeout=3500;

CREATE TABLE IF NOT EXISTS config (
  singleton INTEGER PRIMARY KEY CHECK (singleton=1),
  catalog TEXT NOT NULL CHECK(json_valid(catalog))
) STRICT;

CREATE TABLE IF NOT EXISTS documents (
  seq INTEGER PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  kind TEXT GENERATED ALWAYS AS (json_extract(payload,'$.kind')) STORED NOT NULL,
  vendor TEXT GENERATED ALWAYS AS (json_extract(payload,'$.vendor')) STORED NOT NULL,
  ref TEXT GENERATED ALWAYS AS (json_extract(payload,'$.ref')) STORED NOT NULL,
  po TEXT GENERATED ALWAYS AS (json_extract(payload,'$.po')) STORED NOT NULL,
  currency TEXT GENERATED ALWAYS AS (json_extract(payload,'$.currency')) STORED,
  net INTEGER GENERATED ALWAYS AS (json_extract(payload,'$.net')) STORED,
  CHECK(kind IN ('invoice','receipt'))
) STRICT;

CREATE TRIGGER IF NOT EXISTS protect_document_update BEFORE UPDATE ON documents
BEGIN SELECT RAISE(ABORT,'append-only document log'); END;

CREATE TRIGGER IF NOT EXISTS protect_document_delete BEFORE DELETE ON documents
BEGIN SELECT RAISE(ABORT,'append-only document log'); END;

CREATE TABLE IF NOT EXISTS decisions (
  seq INTEGER PRIMARY KEY REFERENCES documents(seq),
  status TEXT NOT NULL CHECK(status IN ('counted','ready','repeat','hold')),
  reasons TEXT NOT NULL CHECK(json_valid(reasons))
) STRICT;

CREATE VIEW IF NOT EXISTS order_lines AS
SELECT json_extract(o.value,'$.po') AS po,
       json_extract(o.value,'$.vendor') AS vendor,
       json_extract(o.value,'$.currency') AS currency,
       json_extract(l.value,'$.sku') AS sku,
       json_extract(l.value,'$.unit') AS unit,
       json_extract(l.value,'$.qty') AS ordered,
       json_extract(l.value,'$.price') AS price
FROM config AS c, json_each(c.catalog) AS o, json_each(o.value,'$.lines') AS l;

CREATE VIEW IF NOT EXISTS movements AS
SELECT d.seq,d.po,d.kind,d.vendor,d.ref,d.currency,d.net,j.status,
       json_extract(l.value,'$.sku') AS sku,
       json_extract(l.value,'$.unit') AS unit,
       json_extract(l.value,'$.qty') AS qty,
       json_extract(l.value,'$.price') AS price
FROM documents AS d JOIN decisions AS j USING(seq), json_each(d.payload,'$.lines') AS l;

CREATE VIEW IF NOT EXISTS balances AS
WITH sums AS (
  SELECT po,sku,
         SUM(CASE WHEN status='counted' THEN qty ELSE 0 END) AS received,
         SUM(CASE WHEN status='ready' THEN qty ELSE 0 END) AS allocated
  FROM movements
  GROUP BY po,sku
)
SELECT p.po,p.sku,p.ordered,coalesce(s.received,0) AS received,coalesce(s.allocated,0) AS allocated
FROM order_lines AS p LEFT JOIN sums AS s USING(po,sku);

-- Conservation, source agreement and duplicate checks independent of the JS totals.
CREATE VIEW IF NOT EXISTS problems AS
SELECT 'quantity' AS check_name, po AS evidence FROM balances
WHERE allocated > received OR received > ordered OR allocated < 0 OR received < 0
UNION ALL
SELECT 'source',m.ref FROM movements AS m
LEFT JOIN order_lines AS p ON m.po=p.po AND m.sku=p.sku
WHERE m.status IN ('ready','counted') AND (
  p.sku IS NULL OR m.vendor<>p.vendor OR m.unit<>p.unit
  OR (m.status='ready' AND (m.kind<>'invoice' OR m.price<>p.price OR m.currency<>p.currency))
  OR (m.status='counted' AND m.kind<>'receipt'))
UNION ALL
SELECT 'net',ref FROM movements WHERE status='ready'
GROUP BY seq HAVING sum(qty*price)<>net
UNION ALL
SELECT 'identity',d.ref FROM documents AS d JOIN decisions AS j USING(seq)
GROUP BY d.kind,d.vendor,d.ref
HAVING SUM(j.status IN ('ready','counted'))>1 OR
       (COUNT(DISTINCT d.payload)>1 AND SUM(j.status<>'hold')>0)
UNION ALL
SELECT 'missing',d.ref FROM documents AS d LEFT JOIN decisions AS j USING(seq)
WHERE j.seq IS NULL;
