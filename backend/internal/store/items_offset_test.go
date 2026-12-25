package store

import (
	"fmt"
	"testing"
)

// seedItems crea un feed con n items y devuelve sus ids en orden ascendente.
func seedItems(t *testing.T, st *Store, uid int64, n int) []int64 {
	t.Helper()
	items := make([]NewItem, 0, n)
	for i := 1; i <= n; i++ {
		items = append(items, NewItem{GUID: fmt.Sprintf("g%d", i), GUIDHash: fmt.Sprintf("h%d", i)})
	}
	if _, err := st.CreateFeed(uid, "https://r.example/f", nil, "t", "https://r.example", "", items); err != nil {
		t.Fatal(err)
	}
	f := ItemFilter{UserID: uid, Type: 3, GetRead: true, BatchSize: -1, OldestFirst: true}
	got, err := st.ListItems(f)
	if err != nil {
		t.Fatal(err)
	}
	ids := make([]int64, 0, len(got))
	for _, it := range got {
		ids = append(ids, it.ID)
	}
	if len(ids) != n {
		t.Fatalf("sembrados %d items, leídos %d", n, len(ids))
	}
	return ids
}

func listIDs(t *testing.T, st *Store, f ItemFilter) []int64 {
	t.Helper()
	got, err := st.ListItems(f)
	if err != nil {
		t.Fatal(err)
	}
	ids := make([]int64, 0, len(got))
	for _, it := range got {
		ids = append(ids, it.ID)
	}
	return ids
}

// TestOffsetExcludesCursor: el offset es el id del último item que ya tiene el
// cliente, así que la página siguiente NO debe volver a incluirlo. Con "<="
// aparecía repetido en cada "cargar más" (#130).
func TestOffsetExcludesCursor(t *testing.T) {
	st, uid := newTestStore(t)
	ids := seedItems(t, st, uid, 6) // ascendente: [1..6] relativos
	base := ItemFilter{UserID: uid, Type: 3, GetRead: true, BatchSize: 3}

	page1 := listIDs(t, st, base)
	if len(page1) != 3 {
		t.Fatalf("página 1: %v", page1)
	}
	cursor := page1[len(page1)-1]

	next := base
	next.OffsetID = cursor
	page2 := listIDs(t, st, next)

	for _, id := range page2 {
		if id == cursor {
			t.Fatalf("la página 2 repite el cursor %d: %v", cursor, page2)
		}
		if id > cursor {
			t.Fatalf("la página 2 trae items más nuevos que el cursor: %d > %d", id, cursor)
		}
	}
	if len(page2) != 3 {
		t.Fatalf("página 2 debía completar el lote: %v (de %v)", page2, ids)
	}
}

// TestOffsetFollowsSortDirection: en ascendente la página siguiente son los ids
// MAYORES que el cursor. Con la comparación fija en "<=" se devolvía otra vez la
// misma página y "cargar más" no avanzaba nunca (#130).
func TestOffsetFollowsSortDirection(t *testing.T) {
	st, uid := newTestStore(t)
	seedItems(t, st, uid, 6)
	base := ItemFilter{UserID: uid, Type: 3, GetRead: true, BatchSize: 3, OldestFirst: true}

	page1 := listIDs(t, st, base)
	cursor := page1[len(page1)-1]

	next := base
	next.OffsetID = cursor
	page2 := listIDs(t, st, next)

	if len(page2) == 0 {
		t.Fatal("página 2 vacía habiendo más items")
	}
	for _, id := range page2 {
		if id <= cursor {
			t.Fatalf("la página 2 vuelve atrás: %d <= %d (%v tras %v)", id, cursor, page2, page1)
		}
	}
}

// TestOffsetWalksEverythingOnce: recorrer el feed entero por páginas, en los dos
// órdenes, tiene que dar cada item exactamente una vez. Es la propiedad que
// importa; los dos tests de arriba solo miran la primera frontera.
func TestOffsetWalksEverythingOnce(t *testing.T) {
	st, uid := newTestStore(t)
	ids := seedItems(t, st, uid, 7) // 7 con lotes de 3: última página incompleta

	for _, oldestFirst := range []bool{false, true} {
		t.Run(fmt.Sprintf("oldestFirst=%v", oldestFirst), func(t *testing.T) {
			f := ItemFilter{UserID: uid, Type: 3, GetRead: true, BatchSize: 3, OldestFirst: oldestFirst}
			seen := map[int64]int{}
			var walked []int64
			for page := 0; page < 10; page++ {
				got := listIDs(t, st, f)
				if len(got) == 0 {
					break
				}
				for _, id := range got {
					seen[id]++
					walked = append(walked, id)
				}
				// El cursor que manda el cliente: el último de la página.
				f.OffsetID = got[len(got)-1]
				if int64(len(got)) < f.BatchSize {
					break
				}
			}
			if len(walked) != len(ids) {
				t.Fatalf("recorridos %d items de %d: %v", len(walked), len(ids), walked)
			}
			for _, id := range ids {
				if seen[id] != 1 {
					t.Fatalf("item %d visto %d veces (esperaba 1): %v", id, seen[id], walked)
				}
			}
		})
	}
}

// TestOffsetZeroListsFromTheStart: sin offset no se filtra nada. Protege el
// `> 0`, que es lo que distingue "sin cursor" de "cursor en el primer item".
func TestOffsetZeroListsFromTheStart(t *testing.T) {
	st, uid := newTestStore(t)
	ids := seedItems(t, st, uid, 4)
	f := ItemFilter{UserID: uid, Type: 3, GetRead: true, BatchSize: -1, OffsetID: 0}
	if got := listIDs(t, st, f); len(got) != len(ids) {
		t.Fatalf("sin offset debían salir los %d items, salieron %d", len(ids), len(got))
	}
}
