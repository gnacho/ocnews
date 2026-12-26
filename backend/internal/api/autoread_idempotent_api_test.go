package api

import (
	"encoding/json"
	"testing"
)

type autoReadResp struct {
	Rule struct {
		ID           int64  `json:"id"`
		FeedID       int64  `json:"feedId"`
		TitlePattern string `json:"titlePattern"`
	} `json:"rule"`
}

type autoReadListResp struct {
	Rules []struct {
		ID           int64  `json:"id"`
		TitlePattern string `json:"titlePattern"`
	} `json:"rules"`
}

// TestAutoReadAddIdempotent cubre POST /auto-read repetido (#161). El alta no
// comprobaba nada y la tabla no tenía restricción, así que repetirla dejaba dos
// reglas idénticas en la lista, cada una con su botón de borrar.
func TestAutoReadAddIdempotent(t *testing.T) {
	e := newTestEnv(t, &fakeFetcher{})

	body := map[string]any{"feedId": 0, "titlePattern": `(?i)urgente`}

	code, raw := e.do(t, "POST", "/auto-read", e.user, e.pass, body)
	if code != 201 {
		t.Fatalf("la primera alta crea la regla, debería ser 201: %d %s", code, raw)
	}
	var first autoReadResp
	if err := json.Unmarshal(raw, &first); err != nil {
		t.Fatal(err)
	}
	if first.Rule.ID == 0 {
		t.Fatalf("el alta debería devolver la regla con su id: %s", raw)
	}

	// Repetida: el estado que el cliente quería ya se cumple, así que no es un
	// error. 200 en vez de 201 porque no se ha creado nada.
	code, raw = e.do(t, "POST", "/auto-read", e.user, e.pass, body)
	if code != 200 {
		t.Fatalf("repetir el alta no crea nada, debería ser 200 y no %d: %s", code, raw)
	}
	var second autoReadResp
	if err := json.Unmarshal(raw, &second); err != nil {
		t.Fatal(err)
	}
	// El id es lo que decide: el frontend reemplaza por id (autoReadWithRule,
	// #159), así que un id nuevo le dejaría la regla dos veces en pantalla.
	if second.Rule.ID != first.Rule.ID {
		t.Errorf("debería devolver la regla existente: id %d, esperaba %d", second.Rule.ID, first.Rule.ID)
	}
	if second.Rule.TitlePattern != `(?i)urgente` {
		t.Errorf("el cuerpo debería ser la regla, no un error: %s", raw)
	}

	code, raw = e.do(t, "GET", "/auto-read", e.user, e.pass, nil)
	if code != 200 {
		t.Fatalf("listar: %d %s", code, raw)
	}
	var list autoReadListResp
	if err := json.Unmarshal(raw, &list); err != nil {
		t.Fatal(err)
	}
	if len(list.Rules) != 1 {
		t.Errorf("tras dos altas iguales debería haber una sola regla, hay %d: %s", len(list.Rules), raw)
	}

	// El espacio sobrante ya lo recortaba el handler; con el índice puesto eso
	// pasa de cosmética a ser lo que decide si hay duplicado.
	code, raw = e.do(t, "POST", "/auto-read", e.user, e.pass,
		map[string]any{"feedId": 0, "titlePattern": "  (?i)urgente  "})
	if code != 200 {
		t.Errorf("el mismo patrón con espacios alrededor es el mismo, debería ser 200 y no %d: %s", code, raw)
	}

	// Y un patrón distinto sí se crea: la idempotencia no puede tragarse altas
	// legítimas.
	code, raw = e.do(t, "POST", "/auto-read", e.user, e.pass,
		map[string]any{"feedId": 0, "titlePattern": `^Patrocinado`})
	if code != 201 {
		t.Errorf("un patrón nuevo debería crearse con 201, tengo %d: %s", code, raw)
	}
}
