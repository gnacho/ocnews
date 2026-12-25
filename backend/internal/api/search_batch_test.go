package api

import (
	"fmt"
	"strings"
	"testing"

	"github.com/gnacho/ocnews/backend/internal/store"
)

// searchCount pide una búsqueda y devuelve cuántos artículos vinieron.
func searchCount(t *testing.T, e *testEnv, path, query string) int {
	t.Helper()
	code, body := e.do(t, "GET", path+"?"+query, e.user, e.pass, nil)
	if code != 200 {
		t.Fatalf("GET %s?%s: %d %s", path, query, code, body)
	}
	var res struct{ Items []store.Item }
	decode(t, body, &res)
	return len(res.Items)
}

// TestSearchBatchSize: el recorte del tamaño de página estaba copiado en los
// dos endpoints de búsqueda y los dos tenían el mismo agujero - el 0 se colaba
// y devolvía el archivo entero - además de dar 100 a quien pedía 500, menos que
// a quien pedía 200 (#176).
func TestSearchBatchSize(t *testing.T) {
	e := newTestEnv(t, &fakeFetcher{})
	// el fake genera len(url) items titulados "Item %d de %s"
	url := "https://feed.example/" + strings.Repeat("a", 250-21)
	if code, body := e.do(t, "POST", "/feeds", e.user, e.pass,
		map[string]string{"url": url}); code != 200 {
		t.Fatalf("crear feed: %d %s", code, body)
	}

	code, body := e.do(t, "POST", "/searches", e.user, e.pass,
		map[string]string{"name": "todos", "query": "Item"})
	if code != 200 {
		t.Fatalf("crear búsqueda guardada: %d %s", code, body)
	}
	var created struct {
		Search struct {
			ID int64 `json:"id"`
		} `json:"search"`
	}
	decode(t, body, &created)
	saved := fmt.Sprintf("/searches/%d/items", created.Search.ID)

	cases := []struct {
		name  string
		query string
		want  int
	}{
		{"ausente: el valor por defecto", "query=Item", searchBatchDefault},
		{"dentro del rango", "query=Item&batchSize=10", 10},
		{"el tope", fmt.Sprintf("query=Item&batchSize=%d", searchBatchMax), searchBatchMax},
		{"por encima del tope: el tope, no el defecto", "query=Item&batchSize=5000", searchBatchMax},
		{"negativo: el valor por defecto", "query=Item&batchSize=-1", searchBatchDefault},
		{"cero: ninguno, no todos", "query=Item&batchSize=0", 0},
		{"basura: el valor por defecto", "query=Item&batchSize=abc", searchBatchDefault},
	}
	// los dos endpoints llevan el mismo recorte: ya no hay dos copias que
	// puedan separarse
	for _, path := range []string{"/items/search", saved} {
		for _, c := range cases {
			q := c.query
			if path == saved {
				q = strings.TrimPrefix(strings.ReplaceAll(q, "query=Item&", ""), "query=Item")
			}
			if got := searchCount(t, e, path, q); got != c.want {
				t.Errorf("%s %s (%s): %d items, esperados %d", path, c.name, q, got, c.want)
			}
		}
	}
}

// TestSearchAPIPaginates: con el límite por defecto el cliente tiene que poder
// pasar del primer centenar, que es justo lo que no podía hacer.
func TestSearchAPIPaginates(t *testing.T) {
	e := newTestEnv(t, &fakeFetcher{})
	url := "https://feed.example/" + strings.Repeat("a", 150-21)
	if code, body := e.do(t, "POST", "/feeds", e.user, e.pass,
		map[string]string{"url": url}); code != 200 {
		t.Fatalf("crear feed: %d %s", code, body)
	}

	ids := func(query string) []int64 {
		code, body := e.do(t, "GET", "/items/search?"+query, e.user, e.pass, nil)
		if code != 200 {
			t.Fatalf("search: %d %s", code, body)
		}
		var res struct{ Items []store.Item }
		decode(t, body, &res)
		out := make([]int64, 0, len(res.Items))
		for _, it := range res.Items {
			out = append(out, it.ID)
		}
		return out
	}

	page1 := ids("query=Item")
	if len(page1) != searchBatchDefault {
		t.Fatalf("página 1: %d items", len(page1))
	}
	page2 := ids(fmt.Sprintf("query=Item&offset=%d", page1[len(page1)-1]))
	if len(page2) == 0 {
		t.Fatalf("la página 2 vino vacía con 150 resultados y un límite de %d", searchBatchDefault)
	}
	for _, got := range page2 {
		for _, had := range page1 {
			if got == had {
				t.Fatalf("la página 2 repite el id %d", got)
			}
		}
	}
	if len(page1)+len(page2) != 150 {
		t.Fatalf("dos páginas dan %d de 150 resultados", len(page1)+len(page2))
	}
}
