package privacy

import "testing"

func TestStripAffiliateAmazon(t *testing.T) {
	cases := []struct{ in, want string }{
		// etiqueta de afiliado + rastro de la tienda
		{"https://www.amazon.es/dp/B0ABC123?tag=medio-21&th=1&psc=1", "https://www.amazon.es/dp/B0ABC123?psc=1&th=1"},
		// subdominio y TLD distintos, más enlace patrocinado
		{"https://smile.amazon.com/gp/product/B0X?tag=medio-20&linkCode=ogi&ascsubtag=abc", "https://smile.amazon.com/gp/product/B0X"},
		// campaña y creatividad de Amazon Associates
		{"https://www.amazon.co.uk/stores/page/ABC?camp=123&creative=456&tag=m-21", "https://www.amazon.co.uk/stores/page/ABC"},
	}
	for _, c := range cases {
		if got := StripAffiliate(c.in); got != c.want {
			t.Errorf("StripAffiliate(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}

func TestStripAffiliateOtherNetworks(t *testing.T) {
	cases := []struct{ in, want string }{
		{"https://es.aliexpress.com/item/100.html?aff_fcid=x&aff_platform=api&scm=1007.1&gatewayAdapt=glo2esp", "https://es.aliexpress.com/item/100.html?gatewayAdapt=glo2esp"},
		{"https://www.ebay.es/itm/123?campid=533&customid=abc&mkcid=1&hash=item1", "https://www.ebay.es/itm/123?hash=item1"},
		{"https://www.booking.com/hotel/es/x.html?aid=304142&label=feed-123&checkin=2026-01-01", "https://www.booking.com/hotel/es/x.html?checkin=2026-01-01"},
		// parámetro global de afiliación en un host cualquiera
		{"https://tienda.example/p/1?affiliate_id=abc&color=red", "https://tienda.example/p/1?color=red"},
	}
	for _, c := range cases {
		if got := StripAffiliate(c.in); got != c.want {
			t.Errorf("StripAffiliate(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}

func TestStripAffiliateRespectsForeignTags(t *testing.T) {
	// tag, campid o aid fuera de su red son parámetros legítimos: no se tocan.
	cases := []string{
		"https://blog.example/post?tag=linux",
		"https://foro.example/hilo?campid=7",
		"https://mapa.example/?aid=10",
		"https://casa.example/?origin=manual",
		// un host que solo contiene la palabra no es la red
		"https://amazon-casa.example/?tag=muebles",
	}
	for _, in := range cases {
		if got := StripAffiliate(in); got != in {
			t.Errorf("StripAffiliate(%q) = %q, debería dejarla igual", in, got)
		}
	}
}

func TestStripAffiliateKeepsURLWhenNothingToRemove(t *testing.T) {
	for _, in := range []string{
		"",
		"https://ejemplo.example/a",
		"mailto:alguien@ejemplo.example",
		"no es una url",
	} {
		if got := StripAffiliate(in); got != in {
			t.Errorf("StripAffiliate(%q) = %q, debería dejarla igual", in, got)
		}
	}
}

func TestCleanHrefCombinesTrackingAndAffiliate(t *testing.T) {
	in := "https://www.amazon.es/dp/B0ABC?tag=medio-21&utm_source=telegram&th=1"
	want := "https://www.amazon.es/dp/B0ABC?th=1"
	if got := CleanHref(in, LevelClean); got != want {
		t.Errorf("CleanHref(%q) = %q, want %q", in, got, want)
	}
	if got := CleanHref(in, LevelOff); got != in {
		t.Errorf("off no debe tocar el enlace: %q", got)
	}
}

func TestCleanHrefStripsAffiliateFromUnwrappedDestination(t *testing.T) {
	// el intermediario lleva a Amazon con su etiqueta: el destino también se limpia
	in := "https://go.medio.example/out?url=https%3A%2F%2Fwww.amazon.es%2Fdp%2FB0ABC%3Ftag%3Dmedio-21"
	want := "https://www.amazon.es/dp/B0ABC"
	if got := CleanHref(in, LevelClean); got != want {
		t.Errorf("CleanHref(%q) = %q, want %q", in, got, want)
	}
}

func TestCleanLinksAffiliate(t *testing.T) {
	in := `<p><a href="https://www.amazon.es/dp/B0ABC?tag=medio-21">compra</a></p>`
	out := CleanLinks(in, LevelClean)
	if want := `<p><a href="https://www.amazon.es/dp/B0ABC">compra</a></p>`; out != want {
		t.Errorf("CleanLinks = %q, want %q", out, want)
	}
}
