package store

import (
	"fmt"
	"strings"
	"testing"
)

// TestAutoReadAddIsIdempotent: pedir dos veces la misma regla devuelve la misma
// fila, no una segunda. Antes de #161 nada lo impedía y la lista enseñaba dos
// entradas idénticas con dos botones de borrar.
func TestAutoReadAddIsIdempotent(t *testing.T) {
	st, uid := newTestStore(t)
	f, err := st.CreateFeed(uid, "https://r.example/f", nil, "t", "https://r.example", "", nil)
	if err != nil {
		t.Fatal(err)
	}

	first, created, err := st.AddAutoRead(uid, f.ID, `(?i)urgente`)
	if err != nil {
		t.Fatal(err)
	}
	if !created {
		t.Error("la primera alta debería informar de que creó la regla")
	}

	// Actividad normal entre las dos altas: el usuario suscribe feeds. Importa
	// para el test, no es ambientación. Si el alta leyera la regla por
	// LastInsertId en vez de por su tripleta, tras un INSERT que no insertó nada
	// ese valor apunta a la última fila que la conexión sí insertó - medido:
	// devuelve el id del último feed, no el de la regla -, así que sin estas
	// altas intermedias los dos ids coincidirían por casualidad y el fallo
	// pasaría desapercibido.
	for i := 0; i < 3; i++ {
		if _, err := st.CreateFeed(uid, fmt.Sprintf("https://r%d.example/f", i), nil, "t",
			"https://r.example", "", nil); err != nil {
			t.Fatal(err)
		}
	}

	second, created, err := st.AddAutoRead(uid, f.ID, `(?i)urgente`)
	if err != nil {
		t.Fatal(err)
	}
	if created {
		t.Error("la segunda alta no creó nada, no debería decir que sí")
	}
	// Lo que importa de verdad: el id. El frontend reemplaza por id
	// (autoReadWithRule, #159), así que un id nuevo le dejaría dos filas.
	if second.ID != first.ID {
		t.Errorf("la segunda alta debería devolver la regla existente: id %d, esperaba %d", second.ID, first.ID)
	}
	if second.TitlePattern != first.TitlePattern || second.FeedID != first.FeedID {
		t.Errorf("la regla devuelta no es la misma: %+v contra %+v", second, first)
	}

	rules, err := st.ListAutoRead(uid)
	if err != nil {
		t.Fatal(err)
	}
	if len(rules) != 1 {
		t.Fatalf("debería haber una sola regla, hay %d: %+v", len(rules), rules)
	}
}

// TestAutoReadUniqueIsScoped: el índice único no puede ser tan ancho que impida
// reglas legítimas. El mismo patrón para dos feeds distintos, o global y para un
// feed a la vez, son reglas diferentes y deben convivir; y dos usuarios no se
// pisan.
func TestAutoReadUniqueIsScoped(t *testing.T) {
	st, uid := newTestStore(t)
	f1, _ := st.CreateFeed(uid, "https://r1.example/f", nil, "t1", "https://r1.example", "", nil)
	f2, _ := st.CreateFeed(uid, "https://r2.example/f", nil, "t2", "https://r2.example", "", nil)

	for _, feedID := range []int64{0, f1.ID, f2.ID} {
		if _, created, err := st.AddAutoRead(uid, feedID, `(?i)oferta`); err != nil {
			t.Fatalf("feed %d: %v", feedID, err)
		} else if !created {
			t.Errorf("feed %d: el mismo patrón en otro feed es otra regla, debería crearse", feedID)
		}
	}
	rules, _ := st.ListAutoRead(uid)
	if len(rules) != 3 {
		t.Fatalf("global + dos feeds son tres reglas, hay %d", len(rules))
	}

	other, err := st.CreateUser("otro", "x", "otro", "user")
	if err != nil {
		t.Fatal(err)
	}
	if _, created, err := st.AddAutoRead(other, 0, `(?i)oferta`); err != nil {
		t.Fatal(err)
	} else if !created {
		t.Error("otro usuario con el mismo patrón global debería poder crearlo")
	}
	if mine, _ := st.ListAutoRead(uid); len(mine) != 3 {
		t.Errorf("las reglas del otro usuario no deberían aparecer aquí: %d", len(mine))
	}
}

// TestAutoReadMigrationDeduplicates: una instalación que ya tenga duplicados
// (creados antes de que existiera el índice) se limpia al migrar, conservando el
// id más bajo de cada grupo. Sin ese DELETE previo el CREATE UNIQUE INDEX falla
// y la base de datos no abre.
func TestAutoReadMigrationDeduplicates(t *testing.T) {
	st, uid := newTestStore(t)
	f, _ := st.CreateFeed(uid, "https://r.example/f", nil, "t", "https://r.example", "", nil)

	// Volver al estado anterior a la migración para poder meter duplicados como
	// los metía la versión vieja.
	if _, err := st.db.Exec(`DROP INDEX IF EXISTS idx_auto_read_unique`); err != nil {
		t.Fatal(err)
	}
	if _, err := st.db.Exec(`PRAGMA user_version = 18`); err != nil {
		t.Fatal(err)
	}
	ins := `INSERT INTO auto_read (user_id, feed_id, title_pattern) VALUES (?, ?, ?)`
	for _, row := range []struct {
		feedID  int64
		pattern string
	}{
		{0, `(?i)urgente`},    // id 1, el superviviente del grupo
		{0, `(?i)urgente`},    // id 2, duplicado
		{0, `(?i)urgente`},    // id 3, duplicado
		{f.ID, `(?i)oferta`},  // id 4, único de su grupo
		{f.ID, `(?i)oferta`},  // id 5, duplicado
		{0, `^sólo una vez$`}, // id 6, sin duplicados
	} {
		if _, err := st.db.Exec(ins, uid, row.feedID, row.pattern); err != nil {
			t.Fatal(err)
		}
	}
	before, _ := st.ListAutoRead(uid)
	if len(before) != 6 {
		t.Fatalf("montaje: esperaba 6 filas duplicadas, hay %d", len(before))
	}

	if err := st.migrate(); err != nil {
		t.Fatalf("la migración debería deduplicar antes de crear el índice: %v", err)
	}

	after, err := st.ListAutoRead(uid)
	if err != nil {
		t.Fatal(err)
	}
	if len(after) != 3 {
		t.Fatalf("deberían quedar 3 reglas distintas, quedan %d: %+v", len(after), after)
	}
	// El id más bajo de cada grupo, que es el que el usuario creó primero y el
	// que la lista ya venía enseñando arriba.
	want := []int64{1, 4, 6}
	for i, r := range after {
		if r.ID != want[i] {
			t.Errorf("fila %d: id %d, esperaba %d (el más bajo de su grupo)", i, r.ID, want[i])
		}
	}
	// Y el índice tiene que haber quedado puesto, no solo la limpieza hecha.
	if _, created, err := st.AddAutoRead(uid, 0, `(?i)urgente`); err != nil {
		t.Fatal(err)
	} else if created {
		t.Error("tras migrar, repetir una regla existente no debería crear otra")
	}
}

// TestAutoReadUserQueryStillIndexed: la migración borra idx_auto_read_user por
// quedar contenido en el prefijo del índice nuevo. Eso solo vale si la consulta
// por usuario sigue usando un índice, así que se comprueba en vez de suponerlo.
func TestAutoReadUserQueryStillIndexed(t *testing.T) {
	st, uid := newTestStore(t)
	rows, err := st.db.Query(
		`EXPLAIN QUERY PLAN SELECT feed_id, title_pattern FROM auto_read
		 WHERE user_id = ? AND (feed_id = 0 OR feed_id = ?)`, uid, 1)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	var plan []string
	for rows.Next() {
		var a, b, c int
		var detail string
		if err := rows.Scan(&a, &b, &c, &detail); err != nil {
			t.Fatal(err)
		}
		plan = append(plan, detail)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	joined := strings.Join(plan, " | ")
	if !strings.Contains(joined, "idx_auto_read_unique") {
		t.Errorf("la consulta del matcher debería seguir usando el índice: %s", joined)
	}
	if strings.Contains(joined, "SCAN auto_read") {
		t.Errorf("la consulta del matcher no debería recorrer la tabla entera: %s", joined)
	}
}
