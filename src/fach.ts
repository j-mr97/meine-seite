import { defineRouteMiddleware, type StarlightRouteData } from '@astrojs/starlight/route-data';
import { FAECHER } from './kapitel';


type Eintrag = StarlightRouteData['sidebar'][number];

// Kapitel sind beim Aufrufen zugeklappt. Starlight klappt das Kapitel der aktuellen Seite
// sonst immer auf. Darum wird die aktuelle Seite nur über aria-current hervorgehoben.
const zuklappen = (eintrag: Eintrag): Eintrag =>
	eintrag.type === 'group'
		? { ...eintrag, collapsed: true, entries: eintrag.entries.map(zuklappen) }
		: eintrag.isCurrent
			? { ...eintrag, isCurrent: false, attrs: { ...eintrag.attrs, 'aria-current': 'page' } }
			: eintrag;

// Läuft für jede Unterrichtsseite und stellt sie auf ihr Fach (= Ordnername) ein.
export const onRequest = defineRouteMiddleware((context) => {
	const route = context.locals.starlightRoute;
	const fach = route.id.split('/')[0];
	if (!(fach in FAECHER)) return;

	// theme.css wählt danach die Akzentfarbe aus
	route.head.push({ tag: 'meta', attrs: { name: 'fach', content: fach } });

	// Seitenleiste: nur das eigene Fach. Zum anderen Fach geht es über die Startseite.
	const { name } = FAECHER[fach as keyof typeof FAECHER];
	route.sidebar = [
		{ type: 'link', label: '← Startseite', href: '/', isCurrent: false, badge: undefined, attrs: {} },
		{ type: 'link', label: '☰ Alle Kapitel', href: `/${fach}/`, isCurrent: false, badge: undefined, attrs: {} },
		// Das Fach selbst bleibt offen, sonst wäre die Seitenleiste leer
		...route.sidebar.filter((eintrag) => eintrag.label === name).map((eintrag) => ({ ...zuklappen(eintrag), collapsed: false }) as Eintrag),
	];

	// „Vorherige/Nächste Seite“ soll ebenfalls im Fach bleiben
	const { prev, next } = route.pagination;
	route.pagination = {
		prev: prev?.href.startsWith(`/${fach}/`) ? prev : undefined,
		next: next?.href.startsWith(`/${fach}/`) ? next : undefined,
	};
});
