package privacy

import (
	"net/url"
	"strings"
)

// Parámetros cuyo único propósito es atribuir una comisión. Se pueden quitar
// en cualquier host porque fuera de un programa de afiliación no significan
// nada. La lista sale del filtro "Legitimate URL Shortener Tool" de
// DandelionSprout (reglas $removeparam del tipo aff*), que lleva años
// manteniéndose contra sitios reales.
var affiliateParams = []string{
	"aff",
	"aff_id",
	"aff_sub",
	"aff_sub2",
	"aff_sub3",
	"aff_sub4",
	"aff_sub5",
	"afftag",
	"afftrack",
	"affname",
	"affil",
	"afflid",
	"affuid",
	"affid",
	"affiliate",
	"affiliate_id",
	"affiliateid",
	"affiliate_location_id",
	"affiliatecustomid",
	"affiliates_ad_id",
	"aff_short_key",
	"aff_request_id",
	"irmpname",
}

// affiliateRule: parámetros de afiliado que solo se quitan en su propia red.
// domainTokens casa con cualquier host que tenga esa etiqueta antes del TLD
// (www.amazon.es, smile.amazon.com, ebay.co.uk...).
type affiliateRule struct {
	domainTokens []string
	params       []string
	prefixes     []string
}

var affiliateRules = []affiliateRule{
	{
		// tag es la etiqueta del afiliado; linkCode, ascsubtag y creativeASIN
		// acompañan a los enlaces patrocinados de la tienda.
		domainTokens: []string{"amazon", "amzn"},
		params:       []string{"tag", "linkcode", "ascsubtag", "creativeasin", "camp", "creative"},
	},
	{
		domainTokens: []string{"aliexpress"},
		params:       []string{"af", "aff_short_key", "aff_request_id"},
		prefixes:     []string{"aff_", "scm"},
	},
	{
		domainTokens: []string{"ebay"},
		params:       []string{"campid", "customid", "mkcid", "mkrid", "toolid", "mkevt", "siteid"},
	},
	{
		domainTokens: []string{"booking"},
		params:       []string{"aid", "label"},
	},
	{
		domainTokens: []string{"fnac"},
		params:       []string{"origin", "ectrans"},
	},
}

// hostHasToken dice si el host lleva alguna de las etiquetas de la regla
// antes del TLD. Se compara etiqueta a etiqueta, así que un dominio como
// amazon-casa.example no casa.
func hostHasToken(host string, tokens []string) bool {
	labels := strings.Split(strings.ToLower(strings.TrimSuffix(host, ".")), ".")
	if len(labels) < 2 {
		return false
	}
	for _, label := range labels[:len(labels)-1] {
		for _, token := range tokens {
			if label == token {
				return true
			}
		}
	}
	return false
}

// isAffiliateParam dice si el parámetro es de afiliación para el host dado.
func isAffiliateParam(host, param string) bool {
	lower := strings.ToLower(param)
	for _, p := range affiliateParams {
		if lower == p {
			return true
		}
	}
	for _, r := range affiliateRules {
		if !hostHasToken(host, r.domainTokens) {
			continue
		}
		for _, p := range r.params {
			if lower == p {
				return true
			}
		}
		for _, prefix := range r.prefixes {
			if strings.HasPrefix(lower, prefix) {
				return true
			}
		}
	}
	return false
}

// StripAffiliate quita los parámetros de afiliación de una URL. Devuelve la
// URL original si no se puede parsear o si no hay nada que quitar.
func StripAffiliate(raw string) string {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme == "" || u.RawQuery == "" {
		return raw
	}
	q := u.Query()
	changed := false
	for param := range q {
		if isAffiliateParam(u.Hostname(), param) {
			q.Del(param)
			changed = true
		}
	}
	if !changed {
		return raw
	}
	u.RawQuery = q.Encode()
	return strings.TrimSuffix(u.String(), "?")
}
