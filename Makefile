UUID := now-playing@formalsnake.dev
PREFIX ?= /usr
DESTDIR ?=
EXTENSIONS := $(DESTDIR)$(PREFIX)/share/gnome-shell/extensions
FILES := $(wildcard extension/*.js) extension/metadata.json extension/stylesheet.css LICENSE NOTICE
SCHEMAS := extension/schemas/org.gnome.shell.extensions.now-playing.gschema.xml extension/schemas/gschemas.compiled

# System-wide, for packages: make install DESTDIR=...
install: $(SCHEMAS)
	install -d "$(EXTENSIONS)/$(UUID)/schemas"
	install -m644 $(FILES) "$(EXTENSIONS)/$(UUID)"
	install -m644 $(SCHEMAS) "$(EXTENSIONS)/$(UUID)/schemas"

# For the current user
install-user:
	$(MAKE) install DESTDIR= PREFIX="$(HOME)/.local"

zip: $(UUID).shell-extension.zip

$(UUID).shell-extension.zip: $(FILES) $(SCHEMAS)
	rm -f $@
	zip -qj $@ $(FILES)
	cd extension && zip -q ../$@ $(SCHEMAS:extension/%=%)

extension/schemas/gschemas.compiled: $(filter %.xml,$(SCHEMAS))
	glib-compile-schemas --strict extension/schemas

check:
	gjs -m tests/grpc.js
	gjs -m tests/applemusic.js

.PHONY: install install-user zip check
