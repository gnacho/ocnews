package api

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gnacho/ocnews/backend/internal/store"
)

// parseID convierte un id en string a int64 (>0).
func parseID(s string) (int64, error) {
	n, err := strconv.ParseInt(s, 10, 64)
	if err != nil {
		return 0, err
	}
	return n, nil
}

// boolParam lee un booleano de query (true|1).
func boolParam(r *http.Request, key string, def bool) bool {
	v := r.URL.Query().Get(key)
	if v == "" {
		return def
	}
	return v == "true" || v == "1"
}

// newestItemID lee {"newestItemId": N} del cuerpo (0 = sin tope).
func newestItemID(r *http.Request, w http.ResponseWriter) (int64, bool) {
	var body struct {
		NewestItemID int64 `json:"newestItemId"`
	}
	if err := decodeBody(r, &body); err != nil {
		errorStatus(w, r, http.StatusUnprocessableEntity, "invalid_body")
		return 0, false
	}
	return body.NewestItemID, true
}

// itemFilterFromRequest construye el filtro común de /items y /items/updated.
func itemFilterFromRequest(r *http.Request, u *store.User, updated bool) (store.ItemFilter, bool) {
	q := r.URL.Query()
	f := store.ItemFilter{UserID: u.ID}

	if v, err := parseID(q.Get("type")); err == nil {
		f.Type = int(v)
	} else {
		f.Type = 3
	}
	if f.Type < 0 || f.Type > 3 {
		return f, false
	}
	if f.Type != 2 && f.Type != 3 {
		if v, err := parseID(q.Get("id")); err == nil {
			f.ID = v
		}
	}
	if updated {
		if v, err := parseID(q.Get("lastModified")); err == nil {
			f.UpdatedSince = v
		}
		f.GetRead = true // updated informa cambios de estado, leídos incluidos
		f.BatchSize = -1 // la spec no define batchSize en /items/updated
		f.IncludeFiltered = true // updated también reporta el estado filtered
	} else {
		f.GetRead = boolParam(r, "getRead", true)
		f.IncludeFiltered = boolParam(r, "getFiltered", false)
		if v, err := parseID(q.Get("batchSize")); err == nil {
			f.BatchSize = v
		} else {
			f.BatchSize = -1
		}
		if v, err := parseID(q.Get("offset")); err == nil {
			f.OffsetID = v
		}
		f.OldestFirst = boolParam(r, "oldestFirst", false)
	}
	return f, true
}

// annotateClusters rellena clusterSize/clusterPrimaryId de los items listados
// (#42): consulta los cluster_keys de la página y su tamaño global por usuario.
func (s *Server) annotateClusters(u *store.User, items []store.Item) {
	if len(items) == 0 {
		return
	}
	ids := make([]int64, 0, len(items))
	for _, it := range items {
		ids = append(ids, it.ID)
	}
	keysByID, err := s.store.ItemClusterKeys(u.ID, ids)
	if err != nil {
		return
	}
	seen := map[string]bool{}
	keys := []string{}
	for _, k := range keysByID {
		if k != "" && !seen[k] {
			seen[k] = true
			keys = append(keys, k)
		}
	}
	clusters, err := s.store.Clusters(u.ID, keys)
	if err != nil {
		return
	}
	for i := range items {
		if k := keysByID[items[i].ID]; k != "" {
			if c, ok := clusters[k]; ok {
				items[i].ClusterSize = c.Size
				items[i].ClusterPrimaryID = c.PrimaryID
			}
		}
	}
}

func (s *Server) listItems(w http.ResponseWriter, r *http.Request) {
	u := user(r)
	f, valid := itemFilterFromRequest(r, u, false)
	if !valid {
		errorStatus(w, r, http.StatusUnprocessableEntity, "invalid_type")
		return
	}
	items, err := s.store.ListItems(f)
	if err != nil {
		s.logError(w, r, "listar items", err)
		return
	}
	s.annotateClusters(u, items)
	s.rewriteAll(items, s.linkHygiene(r))
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (s *Server) updatedItems(w http.ResponseWriter, r *http.Request) {
	u := user(r)
	f, valid := itemFilterFromRequest(r, u, true)
	if !valid {
		errorStatus(w, r, http.StatusUnprocessableEntity, "invalid_type")
		return
	}
	items, err := s.store.ListItems(f)
	if err != nil {
		s.logError(w, r, "items actualizados", err)
		return
	}
	s.annotateClusters(u, items)
	s.rewriteAll(items, s.linkHygiene(r))
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

// searchItems: búsqueda de artículos por query en título/cuerpo/URL.
// Ruta propia de la app bajo la base v1-3 (la spec v1.3 no define search).
const (
	// Tamaño de página de una búsqueda cuando el cliente no pide uno, y el tope
	// que se le acepta. La búsqueda recorre título, cuerpo y URL de todo el
	// archivo, así que la respuesta se acota siempre.
	searchBatchDefault = 100
	searchBatchMax     = 200
)

// searchBatchSize acota el tamaño de página pedido para una búsqueda.
//
// Está aquí una sola vez porque los dos endpoints de búsqueda - la de la barra
// y la guardada - llevaban cada uno su copia del recorte, y las dos con el
// mismo agujero. Por encima del tope se devuelve el TOPE y no el valor por
// defecto: pedir 500 daba 100, menos que pedir 200 (#176).
func searchBatchSize(v int64) int64 {
	if v < 0 {
		return searchBatchDefault
	}
	if v > searchBatchMax {
		return searchBatchMax
	}
	return v
}

func (s *Server) searchItems(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	query := strings.TrimSpace(q.Get("query"))
	if query == "" {
		errorStatus(w, r, http.StatusUnprocessableEntity, "invalid_query")
		return
	}
	u := user(r)
	f, valid := itemFilterFromRequest(r, u, false)
	if !valid {
		errorStatus(w, r, http.StatusUnprocessableEntity, "invalid_type")
		return
	}
	f.BatchSize = searchBatchSize(f.BatchSize)
	items, err := s.store.SearchItems(f, query)
	if err != nil {
		s.logError(w, r, "buscar items", err)
		return
	}
	s.annotateClusters(u, items)
	s.rewriteAll(items, s.linkHygiene(r))
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

// markItem devuelve un handler para marcar un item individual.
// val=true → unread/starred según col; false → lo quita.
func (s *Server) markItem(val bool, col string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := parseID(r.PathValue("itemId"))
		if err != nil || id <= 0 {
			errorStatus(w, r, http.StatusNotFound, "item_not_found")
			return
		}
		u := user(r)
		exists, err := s.store.ItemExists(u.ID, id)
		if err != nil {
			s.logError(w, r, "comprobar item", err)
			return
		}
		if !exists {
			errorStatus(w, r, http.StatusNotFound, "item_not_found")
			return
		}
		var mErr error
		if col == "unread" {
			mErr = s.store.MarkItemsUnreadFlag(u.ID, []int64{id}, val)
		} else {
			mErr = s.store.MarkItemsStarFlag(u.ID, []int64{id}, val)
		}
		if mErr != nil {
			s.logError(w, r, "marcar item", mErr)
			return
		}
		writeEmpty(w)
	}
}

// multipleBody acepta "itemIds" (definiciones de la spec) y "items"
// (sección How To Sync): los clientes reales mandan ambas formas.
type multipleBody struct {
	ItemIDs []int64 `json:"itemIds"`
	Items   []int64 `json:"items"`
}

func (b multipleBody) ids() []int64 {
	return append(b.ItemIDs, b.Items...)
}

func (s *Server) markMultiple(val bool, col string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body multipleBody
		if err := decodeBody(r, &body); err != nil {
			errorStatus(w, r, http.StatusUnprocessableEntity, "invalid_body")
			return
		}
		ids := body.ids()
		if len(ids) == 0 {
			writeEmpty(w)
			return
		}
		var err error
		if col == "unread" {
			err = s.store.MarkItemsUnreadFlag(user(r).ID, ids, val)
		} else {
			err = s.store.MarkItemsStarFlag(user(r).ID, ids, val)
		}
		if err != nil {
			s.logError(w, r, "marcar items", err)
			return
		}
		writeEmpty(w)
	}
}

// markAllRead marca todos los items del usuario hasta newestItemId.
func (s *Server) markAllRead(w http.ResponseWriter, r *http.Request) {
	maxID, ok := newestItemID(r, w)
	if !ok {
		return
	}
	if _, err := s.store.MarkAllRead(user(r).ID, maxID, "all", 0); err != nil {
		s.logError(w, r, "marcar todo leído", err)
		return
	}
	writeEmpty(w)
}
