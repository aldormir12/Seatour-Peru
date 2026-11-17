WITH objetos AS (
    SELECT 'T:' || tablename AS def FROM pg_tables WHERE schemaname = 'public'
    UNION ALL
    SELECT 'I:' || indexname || ':' || indexdef FROM pg_indexes WHERE schemaname = 'public'
    UNION ALL
    SELECT 'C:' || t.relname || ':' || c.conname || ':' || pg_get_constraintdef(c.oid)
      FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = 'public'
    UNION ALL
    SELECT 'A:' || t.relname || ':' || a.attname || ':' || format_type(a.atttypid,a.atttypmod)
        || ':' || a.attnotnull::text || ':' || a.attidentity::text || ':' || coalesce(pg_get_expr(d.adbin,d.adrelid),'')
      FROM pg_attribute a JOIN pg_class t ON t.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE n.nspname = 'public' AND t.relkind IN ('r','p') AND a.attnum > 0 AND NOT a.attisdropped
), normalizados AS (
    -- pg_dump/restauracion puede mover el cast de un array de varchar a cada
    -- literal de texto sin cambiar su significado. Canonicalizar solo ese caso.
    SELECT regexp_replace(
        regexp_replace(
            regexp_replace(def, $r$'([^']*)'::character varying$r$, $r$'\1'$r$, 'g'),
            $r$\('([^']*)'\)::text$r$, $r$'\1'$r$, 'g'),
        $r$\(ARRAY\[([^]]*)\]\)::text\[\]$r$, $r$ARRAY[\1]$r$, 'g') AS def
    FROM objetos
)
SELECT md5(string_agg(def, chr(10) ORDER BY def)) FROM normalizados;
