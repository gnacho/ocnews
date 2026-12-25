package store

import (
	"fmt"
	"testing"
)

// seedSearchable crea un feed con n items cuyo título casa con "lunar", y
// devuelve sus ids en orden ascendente.
func seedSearchable(t *testing.T, st *Store, uid int64, n int) []int64 {
	t.Helper()
	items := make([]NewItem, 0, n)
	for i := 1; i <= n; i++ {
		items = append(items, NewItem{
			GUID:     fmt.Sprintf("s%d", i),
			GUIDHash: fmt.Sprintf("sh%d", i),
			Title:    fmt.Sprintf("lunar eclipse %d", i),
		})
	}
	if _, err := st.CreateFeed(uid, "https://s.example/f", nil, "t", "https://s.example", "", items); err != nil {
		t.Fatal(err)
	}
	ids := searchIDs(t, st, ItemFilter{UserID: uid, Type: 3, GetRead: true, BatchSize: -1, OldestFirst: true}, "lunar")
	if len(ids) != n {
		t.Fatalf("sembrados %d items buscables, leídos %d", n, len(ids))
	}
	return ids
}

func searchIDs(t *testing.T, st *Store, f ItemFilter, query string) []int64 {
	t.Helper()
	got, err := st.SearchItems(f, query)
	if err != nil {
		t.Fatal(err)
	}
	ids := make([]int64, 0, len(got))
	for _, it := range got {
		ids = append(ids, it.ID)
	}
	return ids
}

// TestSearchPaginates: la segunda página de una búsqueda era la primera otra
// vez, porque SearchItems no miraba OffsetID. Con 100 resultados por página eso
// es el archivo entero inalcanzable a partir del primer centenar (#176).
func TestSearchPaginates(t *testing.T) {
	st, uid := newTestStore(t)
	ids := seedSearchable(t, st, uid, 6)
	base := ItemFilter{UserID: uid, Type: 3, GetRead: true, BatchSize: 3}

	page1 := searchIDs(t, st, base, "lunar")
	if len(page1) != 3 {
		t.Fatalf("página 1: %v", page1)
	}
	next := base
	next.OffsetID = page1[len(page1)-1]
	page2 := searchIDs(t, st, next, "lunar")

	if len(page2) != 3 {
		t.Fatalf("página 2: %v", page2)
	}
	for _, got := range page2 {
		for _, had := range page1 {
			if got == had {
				t.Fatalf("la página 2 repite el id %d: %v tras %v", got, page2, page1)
			}
		}
	}
	// descendente: la página 2 son los tres más antiguos
	want := []int64{ids[2], ids[1], ids[0]}
	for i := range want {
		if page2[i] != want[i] {
			t.Fatalf("página 2 = %v, esperada %v", page2, want)
		}
	}
}

// TestSearchOffsetExcludesCursor: el cursor es el último id que el cliente ya
// tiene, así que no vuelve. Con "<=" aparecería repetido en cada "cargar más",
// que es lo que #130 arregló en la lista normal.
func TestSearchOffsetExcludesCursor(t *testing.T) {
	st, uid := newTestStore(t)
	ids := seedSearchable(t, st, uid, 4)
	f := ItemFilter{UserID: uid, Type: 3, GetRead: true, BatchSize: 10, OffsetID: ids[2]}

	got := searchIDs(t, st, f, "lunar")
	for _, id := range got {
		if id == ids[2] {
			t.Fatalf("el cursor %d vuelve en la página siguiente: %v", ids[2], got)
		}
	}
}

// TestSearchOffsetFollowsOrder: en ascendente la página siguiente son los ids
// MAYORES. Con la comparación fija se devolvía la misma página y "cargar más"
// no avanzaba nunca (#130, ahora también aquí).
func TestSearchOffsetFollowsOrder(t *testing.T) {
	st, uid := newTestStore(t)
	ids := seedSearchable(t, st, uid, 6)

	asc := ItemFilter{UserID: uid, Type: 3, GetRead: true, BatchSize: 3, OldestFirst: true}
	page1 := searchIDs(t, st, asc, "lunar")
	if page1[0] != ids[0] {
		t.Fatalf("ascendente debería empezar por el más antiguo: %v", page1)
	}
	next := asc
	next.OffsetID = page1[len(page1)-1]
	page2 := searchIDs(t, st, next, "lunar")
	want := []int64{ids[3], ids[4], ids[5]}
	for i := range want {
		if page2[i] != want[i] {
			t.Fatalf("página 2 ascendente = %v, esperada %v", page2, want)
		}
	}
}

// TestSearchWalksTheWholeArchive: lo que de verdad se pedía. Paginando se
// llega a TODOS los resultados, en los dos órdenes, sin repetir ninguno.
func TestSearchWalksTheWholeArchive(t *testing.T) {
	st, uid := newTestStore(t)
	ids := seedSearchable(t, st, uid, 11)

	for _, oldestFirst := range []bool{false, true} {
		seen := map[int64]bool{}
		f := ItemFilter{UserID: uid, Type: 3, GetRead: true, BatchSize: 3, OldestFirst: oldestFirst}
		for page := 0; page < 20; page++ {
			got := searchIDs(t, st, f, "lunar")
			if len(got) == 0 {
				break
			}
			for _, id := range got {
				if seen[id] {
					t.Fatalf("oldestFirst=%v: id %d devuelto dos veces", oldestFirst, id)
				}
				seen[id] = true
			}
			if int64(len(got)) < f.BatchSize {
				break
			}
			f.OffsetID = got[len(got)-1]
		}
		if len(seen) != len(ids) {
			t.Fatalf("oldestFirst=%v: recorridos %d de %d resultados", oldestFirst, len(seen), len(ids))
		}
	}
}

// TestSearchBatchZeroIsZero: el 0 se colaba entre el recorte del handler
// (`< 0 || > 200`) y la aplicación en el store (`> 0`), así que el valor que
// significa "ninguno" devolvía el archivo ENTERO sin límite (#176).
func TestSearchBatchZeroIsZero(t *testing.T) {
	st, uid := newTestStore(t)
	seedSearchable(t, st, uid, 5)
	f := ItemFilter{UserID: uid, Type: 3, GetRead: true, BatchSize: 0}

	got := searchIDs(t, st, f, "lunar")
	if len(got) != 0 {
		t.Fatalf("BatchSize 0 debería devolver 0 items, devolvió %d: %v", len(got), got)
	}
	// y el mismo 0 en la lista normal hace lo mismo: una sola regla
	if list := listIDs(t, st, f); len(list) != 0 {
		t.Fatalf("ListItems con BatchSize 0 devolvió %d items", len(list))
	}
}

// TestSearchScope: el ámbito de la búsqueda - feed, carpeta, destacados o todo
// - funcionaba pero no lo sujetaba ningún test. El que lleva "con scoping" en
// el título no tiene un solo caso con Type 0 o 1 (#179).
func TestSearchScope(t *testing.T) {
	st, uid := newTestStore(t)
	folder, err := st.CreateFolder(uid, "Tech", nil)
	if err != nil {
		t.Fatal(err)
	}
	inFolder, err := st.CreateFeed(uid, "https://a.example/f", &folder.ID, "A", "", "", []NewItem{
		{GUID: "a1", GUIDHash: "ha1", Title: "lunar eclipse in A"},
	})
	if err != nil {
		t.Fatal(err)
	}
	loose, err := st.CreateFeed(uid, "https://b.example/f", nil, "B", "", "", []NewItem{
		{GUID: "b1", GUIDHash: "hb1", Title: "lunar eclipse in B"},
		{GUID: "b2", GUIDHash: "hb2", Title: "lunar eclipse in B again"},
	})
	if err != nil {
		t.Fatal(err)
	}

	base := ItemFilter{UserID: uid, GetRead: true, BatchSize: -1}
	cases := []struct {
		name string
		typ  int
		id   int64
		want int
	}{
		{"todo", 3, 0, 3},
		{"el feed de dentro de la carpeta", 0, inFolder.ID, 1},
		{"el feed suelto", 0, loose.ID, 2},
		{"la carpeta", 1, folder.ID, 1},
		{"destacados, que no hay", 2, 0, 0},
	}
	for _, c := range cases {
		f := base
		f.Type = c.typ
		f.ID = c.id
		got := searchIDs(t, st, f, "lunar")
		if len(got) != c.want {
			t.Errorf("%s: %d resultados, esperados %d", c.name, len(got), c.want)
		}
	}

	// un ámbito que no existe no se traga la búsqueda entera
	f := base
	f.Type = 0
	f.ID = 99999
	if got := searchIDs(t, st, f, "lunar"); len(got) != 0 {
		t.Errorf("un feed inexistente devolvió %d resultados", len(got))
	}
}
