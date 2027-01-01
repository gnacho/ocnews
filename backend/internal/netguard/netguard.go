// Package netguard: mitiga SSRF en las conexiones salientes. Provee un
// http.Transport cuyo DialContext resuelve el host y rechaza destinos a IPs
// privadas, loopback, link-local o metadata cloud antes de conectar. Se usa
// en TODOS los clientes que fetchean URLs controladas por el usuario
// (feeds, favicons, imágenes, extracción de artículo, discover).
package netguard

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"syscall"
	"time"
)

// extraBlocked: rangos internos que los métodos de net.IP no cubren: CGNAT,
// reservados y los prefijos IPv6 que llevan dentro una IPv4 (NAT64, 6to4, Teredo).
var extraBlocked = mustCIDRs(
	"0.0.0.0/8",
	"100.64.0.0/10",
	"192.0.0.0/24",
	"198.18.0.0/15",
	"240.0.0.0/4",
	"64:ff9b::/96",
	"64:ff9b:1::/48",
	"2002::/16",
	"2001::/32",
)

func mustCIDRs(cidrs ...string) []*net.IPNet {
	out := make([]*net.IPNet, 0, len(cidrs))
	for _, c := range cidrs {
		_, n, err := net.ParseCIDR(c)
		if err != nil {
			panic(err)
		}
		out = append(out, n)
	}
	return out
}

// isBlockedIP decide si una IP no debe alcanzarse (SSRF).
func isBlockedIP(ip net.IP) bool {
	if ip == nil {
		return true
	}
	if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() ||
		ip.IsLinkLocalMulticast() || ip.IsUnspecified() || ip.IsMulticast() {
		return true
	}
	// IPv4-mapped IPv6 (::ffff:a.b.c.d) → analizar la IPv4 subyacente
	if v4 := ip.To4(); v4 != nil {
		if v4.IsLoopback() || v4.IsPrivate() || v4.IsLinkLocalUnicast() ||
			v4.IsLinkLocalMulticast() || v4.IsUnspecified() || v4.IsMulticast() {
			return true
		}
		ip = v4
	}
	for _, n := range extraBlocked {
		if n.Contains(ip) {
			return true
		}
	}
	// Metadata de cloud (169.254.169.254) y rangos reservados habituales
	// (ya cubiertos por IsLinkLocalUnicast para 169.254/16).
	return false
}

// controlBlocked comprueba la IP a la que se conecta de verdad. El nombre puede
// resolver a otra distinta entre la comprobación previa y la conexión.
func controlBlocked(_, address string, _ syscall.RawConn) error {
	host, _, err := net.SplitHostPort(address)
	if err != nil {
		return fmt.Errorf("dirección inválida %q: %w", address, err)
	}
	if isBlockedIP(net.ParseIP(host)) {
		return fmt.Errorf("destino bloqueado (SSRF): %s", address)
	}
	return nil
}

// SafeTransport devuelve un http.Transport con protección SSRF y un
// timeout de dial razonable.
func SafeTransport() *http.Transport {
	dialer := &net.Dialer{Timeout: 10 * time.Second, Control: controlBlocked}
	return &http.Transport{
		Proxy: nil,
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			host, _, err := net.SplitHostPort(addr)
			if err != nil {
				return nil, fmt.Errorf("dirección inválida %q: %w", addr, err)
			}
			if ips, err := net.LookupIP(host); err != nil {
				return nil, fmt.Errorf("resolver %q: %w", host, err)
			} else {
				for _, ip := range ips {
					if isBlockedIP(ip) {
						return nil, fmt.Errorf("destino bloqueado (SSRF): %s -> %s", host, ip)
					}
				}
			}
			return dialer.DialContext(ctx, network, addr)
		},
		MaxIdleConns:          20,
		IdleConnTimeout:       60 * time.Second,
		TLSHandshakeTimeout:   10 * time.Second,
		ResponseHeaderTimeout: 20 * time.Second,
	}
}

// Client devuelve un http.Client listo para uso con el transporte seguro.
func Client(timeout time.Duration) *http.Client {
	return &http.Client{Timeout: timeout, Transport: SafeTransport()}
}

// ClientAllowLocal devuelve un client cuyo transporte permite loopback/local.
// SOLO para tests (httptest escucha en 127.0.0.1); nunca en producción.
func ClientAllowLocal(timeout time.Duration) *http.Client {
	t := SafeTransport()
	t.DialContext = (&net.Dialer{Timeout: 10 * time.Second}).DialContext
	return &http.Client{Timeout: timeout, Transport: t}
}
