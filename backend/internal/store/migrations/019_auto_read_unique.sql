-- Reglas de auto-marcado duplicadas (#161). Nada impedía insertar dos veces la
-- misma (user_id, feed_id, title_pattern): el alta no comprobaba nada y la
-- tabla no tenía restricción. Un duplicado no cambia el resultado -
-- autoReadMatches corta en el primer patrón que casa - pero sale dos veces en
-- la lista, con dos botones de borrar idénticos, y cuesta un MatchString por
-- item nuevo cuando ninguna regla casa.
--
-- Primero se deduplican las filas existentes, porque el índice único no se
-- puede crear mientras queden: se conserva el id más bajo de cada grupo, que es
-- el que el usuario creó primero y el que la interfaz ya venía mostrando arriba
-- (ListAutoRead ordena por id).

DELETE FROM auto_read
WHERE id NOT IN (
  SELECT MIN(id) FROM auto_read GROUP BY user_id, feed_id, title_pattern
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_auto_read_unique
  ON auto_read(user_id, feed_id, title_pattern);

-- idx_auto_read_user queda estrictamente contenido en el prefijo izquierdo del
-- índice nuevo, así que mantenerlo solo añadía una escritura por alta.
DROP INDEX IF EXISTS idx_auto_read_user;
