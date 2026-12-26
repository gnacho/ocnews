package store

import (
	"database/sql"
	"errors"
	"regexp"
)

// AutoReadRule: regla que marca como leídos los items nuevos cuyo título casa
// con el patrón. FeedID 0 = se aplica a todos los feeds del usuario.
type AutoReadRule struct {
	ID           int64  `json:"id"`
	FeedID       int64  `json:"feedId"`
	TitlePattern string `json:"titlePattern"`
}

// ListAutoRead devuelve las reglas de auto-marcado del usuario.
func (s *Store) ListAutoRead(userID int64) ([]AutoReadRule, error) {
	rows, err := s.db.Query(
		`SELECT id, feed_id, title_pattern FROM auto_read WHERE user_id = ? ORDER BY id`, userID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []AutoReadRule{}
	for rows.Next() {
		var r AutoReadRule
		if err := rows.Scan(&r.ID, &r.FeedID, &r.TitlePattern); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// AddAutoRead crea una regla de auto-marcado, o devuelve la que ya hubiera con
// el mismo patrón para el mismo feed. El segundo valor dice cuál de las dos
// cosas pasó.
//
// El alta es idempotente a propósito (#161): pedir una regla que ya existe deja
// el estado que el usuario quería, así que contestar con un error obligaría al
// cliente a tratar como fallo algo que salió bien. Esa es justo la forma del bug
// que arregló #159, donde un alta correcta se reportaba como fallida y el
// usuario reintentaba, dejando duplicados.
func (s *Store) AddAutoRead(userID, feedID int64, pattern string) (*AutoReadRule, bool, error) {
	if feedID != 0 {
		var one int
		err := s.db.QueryRow(`SELECT 1 FROM feeds WHERE user_id = ? AND id = ?`, userID, feedID).Scan(&one)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, false, ErrNotFound
		}
		if err != nil {
			return nil, false, err
		}
	}
	// ON CONFLICT DO NOTHING en vez de consultar primero y luego insertar: así
	// el duplicado lo decide el índice único, no una comprobación que otra
	// escritura podría adelantar.
	res, err := s.db.Exec(
		`INSERT INTO auto_read (user_id, feed_id, title_pattern) VALUES (?, ?, ?)
		 ON CONFLICT(user_id, feed_id, title_pattern) DO NOTHING`,
		userID, feedID, pattern)
	if err != nil {
		return nil, false, err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return nil, false, err
	}
	// Por la tripleta y no por LastInsertId: cuando el INSERT no inserta nada,
	// LastInsertId no se queda vacío, devuelve el último id que esa conexión
	// insertó - de esta tabla o de cualquier otra -, así que leer por él
	// devolvería una regla ajena o ninguna.
	var r AutoReadRule
	err = s.db.QueryRow(
		`SELECT id, feed_id, title_pattern FROM auto_read
		 WHERE user_id = ? AND feed_id = ? AND title_pattern = ?`,
		userID, feedID, pattern).Scan(&r.ID, &r.FeedID, &r.TitlePattern)
	if err != nil {
		return nil, false, err
	}
	return &r, n > 0, nil
}

// DeleteAutoRead borra la regla (ErrNotFound si no existe o es de otro usuario).
func (s *Store) DeleteAutoRead(userID, ruleID int64) error {
	res, err := s.db.Exec(`DELETE FROM auto_read WHERE user_id = ? AND id = ?`, userID, ruleID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

type compiledAutoRead struct {
	feedID  int64
	pattern *regexp.Regexp
}

// autoReadForFeed compila las reglas del usuario que aplican al feed dado.
// Los patrones inválidos (no deberían existir: la API valida) se ignoran.
func (s *Store) autoReadForFeed(userID, feedID int64) ([]compiledAutoRead, error) {
	rows, err := s.db.Query(
		`SELECT feed_id, title_pattern FROM auto_read WHERE user_id = ? AND (feed_id = 0 OR feed_id = ?)`,
		userID, feedID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []compiledAutoRead{}
	for rows.Next() {
		var fid int64
		var pat string
		if err := rows.Scan(&fid, &pat); err != nil {
			return nil, err
		}
		if re, err := regexp.Compile(pat); err == nil {
			out = append(out, compiledAutoRead{feedID: fid, pattern: re})
		}
	}
	return out, rows.Err()
}
