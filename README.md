# Informatik & Musik

Unterrichtswebsite, gebaut mit [Astro](https://docs.astro.build) und [Starlight](https://starlight.astro.build). Benötigt Node.js 22.23.4 oder neuer.

| Befehl            | Wirkung                                           |
| ----------------- | ------------------------------------------------- |
| `npm install`     | Abhängigkeiten installieren                       |
| `npm run dev`     | Vorschau beim Bearbeiten, `http://localhost:4321` |
| `npm run build`   | Fertige Website in `dist/` erzeugen               |
| `npm run preview` | Fertige Website lokal ansehen                     |

## Neue Seite anlegen

Eine `.md`-Datei in einem Kapitelordner wie `src/content/docs/informatik/hamster/` oder `src/content/docs/musik/musiktheorie/` ablegen. Sie erscheint automatisch in der Seitenleiste. Neue Kapitelordner in `astro.config.mjs` unter `sidebar` eintragen.

```md
---
title: Titel der Seite
sidebar:
  order: 2
---

Hier steht der Text.
```

Für Komponenten wie die Klaviatur die Endung `.mdx` verwenden, siehe `src/content/docs/musik/musiktheorie/intervalle.mdx`.

Für Seiten in Java und Python sowie für Quizfragen siehe `src/content/docs/informatik/hamster/erste-schritte.mdx`. Ein Link mit `?sprache=python` am Ende öffnet die Seite direkt in Python.
