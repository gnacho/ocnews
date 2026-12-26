package api

import (
	"fmt"
	"strings"
	"testing"
)

type sharesResp struct {
	Shares []struct {
		Token     string `json:"token"`
		ItemID    int64  `json:"itemId"`
		URL       string `json:"url"`
		Title     string `json:"title"`
		FeedTitle string `json:"feedTitle"`
		CreatedAt int64  `json:"createdAt"`
	} `json:"shares"`
}

// TestSharesInventory cubre GET /shares (#141): antes de existir, compartir
// creaba una URL pública y después no había forma de enumerar cuáles existían.
func TestSharesInventory(t *testing.T) {
	e := newTestEnv(t, &fakeFetcher{})

	// Lista vacía: tiene que ser [] y no null, porque el lector la recorre sin
	// comprobar antes.
	code, body := e.do(t, "GET", "/shares", e.user, e.pass, nil)
	if code != 200 {
		t.Fatalf("listar sin comparticiones: %d %s", code, body)
	}
	if !strings.Contains(string(body), `"shares":[]`) {
		t.Errorf("lista vacía debería serializar como [], tengo: %s", body)
	}

	_, body = e.do(t, "POST", "/feeds", e.user, e.pass, map[string]string{"url": "https://sh.example/f"})
	var feedResp struct {
		Feeds []struct {
			ID    int64
			Title string
		}
	}
	decode(t, body, &feedResp)
	if len(feedResp.Feeds) != 1 {
		t.Fatalf("feed no creado: %s", body)
	}
	feedTitle := feedResp.Feeds[0].Title

	_, body = e.do(t, "GET", "/items?type=0&id="+fmt.Sprint(feedResp.Feeds[0].ID), e.user, e.pass, nil)
	var items struct {
		Items []struct {
			ID    int64
			Title string
		}
	}
	decode(t, body, &items)
	if len(items.Items) < 2 {
		t.Fatalf("hacen falta 2 items para probar el orden, tengo %d: %s", len(items.Items), body)
	}
	// Ordenados de menor a mayor id para que la aserción de orden sea
	// determinista pase lo que pase con el empate de created_at: si los dos
	// caen en el mismo segundo manda item_id DESC, y si no, created_at DESC.
	// Las dos rutas dan el mismo resultado.
	lo, hi := items.Items[0], items.Items[1]
	if lo.ID > hi.ID {
		lo, hi = hi, lo
	}

	for _, it := range []int64{lo.ID, hi.ID} {
		if code, b := e.do(t, "POST", fmt.Sprintf("/items/%d/share", it), e.user, e.pass, nil); code != 200 {
			t.Fatalf("compartir %d: %d %s", it, code, b)
		}
	}

	code, body = e.do(t, "GET", "/shares", e.user, e.pass, nil)
	if code != 200 {
		t.Fatalf("listar: %d %s", code, body)
	}
	var got sharesResp
	decode(t, body, &got)
	if len(got.Shares) != 2 {
		t.Fatalf("esperaba 2 comparticiones, tengo %d: %s", len(got.Shares), body)
	}
	if got.Shares[0].ItemID != hi.ID {
		t.Errorf("orden: esperaba primero el item %d, tengo %d", hi.ID, got.Shares[0].ItemID)
	}

	// Cada fila tiene que responder "¿qué he publicado?" por sí sola: un token
	// suelto no lo hace.
	for _, sh := range got.Shares {
		if sh.Token == "" {
			t.Errorf("item %d sin token", sh.ItemID)
		}
		if want := Base + "/share/" + sh.Token; sh.URL != want {
			t.Errorf("URL de %d: esperaba %q, tengo %q", sh.ItemID, want, sh.URL)
		}
		if sh.Title == "" {
			t.Errorf("item %d sin título de artículo", sh.ItemID)
		}
		if sh.FeedTitle != feedTitle {
			t.Errorf("item %d: título de feed %q, esperaba %q", sh.ItemID, sh.FeedTitle, feedTitle)
		}
		if sh.CreatedAt <= 0 {
			t.Errorf("item %d sin fecha de creación", sh.ItemID)
		}
	}

	// Aislamiento: son URLs públicas, así que ver el inventario ajeno sería
	// filtrar qué ha publicado otro usuario.
	code, body = e.do(t, "GET", "/shares", "otro", "otra1234", nil)
	if code != 200 {
		t.Fatalf("listar como otro usuario: %d %s", code, body)
	}
	var otro sharesResp
	decode(t, body, &otro)
	if len(otro.Shares) != 0 {
		t.Errorf("otro usuario no debería ver ninguna compartición, ve %d: %s", len(otro.Shares), body)
	}

	// Revocar se refleja en el inventario.
	if code, b := e.do(t, "DELETE", fmt.Sprintf("/items/%d/share", hi.ID), e.user, e.pass, nil); code != 204 {
		t.Fatalf("revocar: %d %s", code, b)
	}
	_, body = e.do(t, "GET", "/shares", e.user, e.pass, nil)
	var tras sharesResp
	decode(t, body, &tras)
	if len(tras.Shares) != 1 || tras.Shares[0].ItemID != lo.ID {
		t.Fatalf("tras revocar esperaba solo el item %d: %s", lo.ID, body)
	}
}
