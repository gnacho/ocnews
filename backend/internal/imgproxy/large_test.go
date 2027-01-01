package imgproxy

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

func TestServeSendsALargeImageWhole(t *testing.T) {
	p := newProxy(t)
	body := strings.Repeat("x", maxImageBytes+1000)
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "image/gif")
		_, _ = io.WriteString(w, body)
	}))
	defer ts.Close()
	u := ts.URL + "/big.gif"

	for range 2 {
		w := httptest.NewRecorder()
		p.Serve(w, httptest.NewRequest(http.MethodGet, "/img?u="+url.QueryEscape(u)+"&t="+p.Sign(u), nil))
		if w.Code != http.StatusOK || w.Body.Len() != len(body) {
			t.Fatalf("status %d with %d bytes, want %d", w.Code, w.Body.Len(), len(body))
		}
	}
}

func TestServeMediaOutlivesTheFetchTimeout(t *testing.T) {
	p := newProxy(t)
	p.client.Timeout = 200 * time.Millisecond
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "audio/mpeg")
		if r.Method == http.MethodHead {
			return
		}
		_, _ = io.WriteString(w, "first ")
		w.(http.Flusher).Flush()
		time.Sleep(500 * time.Millisecond)
		_, _ = io.WriteString(w, "last")
	}))
	defer ts.Close()
	u := ts.URL + "/podcast.mp3"

	w := httptest.NewRecorder()
	p.Serve(w, httptest.NewRequest(http.MethodGet, "/img?u="+url.QueryEscape(u)+"&t="+p.Sign(u), nil))
	if got := w.Body.String(); got != "first last" {
		t.Fatalf("body = %q, want the whole file", got)
	}
}

func TestServeSVGIsSandboxed(t *testing.T) {
	p := newProxy(t)
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "image/svg+xml")
		_, _ = io.WriteString(w, "<svg/>")
	}))
	defer ts.Close()
	u := ts.URL + "/logo.svg"

	for range 2 { // the second one comes from the cache
		w := httptest.NewRecorder()
		p.Serve(w, httptest.NewRequest(http.MethodGet, "/img?u="+url.QueryEscape(u)+"&t="+p.Sign(u), nil))
		h := w.Header()
		if !strings.Contains(h.Get("Content-Security-Policy"), "sandbox") ||
			h.Get("X-Content-Type-Options") != "nosniff" || h.Get("Content-Disposition") != "attachment" {
			t.Fatalf("headers = %v", h)
		}
	}
}
