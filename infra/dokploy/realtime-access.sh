# Waits until Realtime has created its table, then applies realtime.sql.
for _ in $(seq 60); do
  if [ "$(psql -qXAt -c "select to_regclass('realtime.messages') is not null")" = t ]; then
    exec psql -qX -f sql/realtime.sql
  fi
  sleep 5
done
echo 'Realtime did not create its table, so there are no live updates' >&2
exit 1
