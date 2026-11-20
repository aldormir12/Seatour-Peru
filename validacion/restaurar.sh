#!/bin/sh
set -eu

[ "$(hostname)" = seatour-validacion-postgres ]
[ "${SEATOUR_VALIDACION:-}" = true ]
[ "${POSTGRES_DB:-}" = seatour_validacion_db ]
[ "${POSTGRES_USER:-}" = seatour_validacion_user ]

# Identidades y socket fijos. No acepta parámetros ni conexiones remotas.
export PGHOST=/var/run/postgresql PGPORT=5432 PGUSER=seatour_validacion_user PGDATABASE=seatour_validacion_db
psql_seguro() { psql -X -v ON_ERROR_STOP=1 "$@"; }
[ "$(psql_seguro -Atc 'SELECT current_database()')" = seatour_validacion_db ]
[ "$(psql_seguro -Atc "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p')")" = 0 ] || {
  echo 'La copia ya contiene tablas. No se sobrescribe ni se elimina nada.' >&2; exit 1;
}

printf '%s  %s\n' \
  f3073f0e7fb3a8e326a04d918a544478099171478d7278252afae3b02b1997ee /respaldo/copia.dump \
  6a59dc6e9dc7075699dc92f64af6ee580fb061b140a27018a7c909c38c7884c7 /pendientes/20261116_actividades_maritimas_tours.sql \
  52bb7e3e4bb2073e47d8971fd47567b6f17be702e944d2f60220885566060b6c /pendientes/20261117_zona_maritima_el_nuro.sql | sha256sum -c -

pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname="$PGDATABASE" /respaldo/copia.dump
psql_seguro -f /pendientes/20261116_actividades_maritimas_tours.sql
psql_seguro -f /pendientes/20261117_zona_maritima_el_nuro.sql
psql_seguro -c "SELECT 'usuarios' tabla, count(*) registros FROM usuarios UNION ALL SELECT 'tours',count(*) FROM tours UNION ALL SELECT 'operadores',count(*) FROM usuarios u JOIN roles r ON u.rol_id=r.id WHERE r.nombre='OPERADOR' UNION ALL SELECT 'embarcaciones',count(*) FROM embarcaciones UNION ALL SELECT 'salidas',count(*) FROM salidas_programadas UNION ALL SELECT 'reservas',count(*) FROM reservas;"
echo 'Copia temporal restaurada y SQL aplicados. No se han arrancado aplicaciones.'
