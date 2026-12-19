// Package web embeds the browser client (web/public).
package web

import (
	"embed"
	"io/fs"
)

//go:embed all:public
var embedded embed.FS

// Public is the client file system; its root holds index.html.
var Public fs.FS

func init() {
	sub, err := fs.Sub(embedded, "public")
	if err != nil {
		panic(err)
	}
	Public = sub
}
