import { defineRouteMiddleware } from '@astrojs/starlight/route-data';

const faecher = { informatik: 'Informatik', musik: 'Musik' };

// Läuft für jede Unterrichtsseite und stellt sie auf ihr Fach (= Ordnername) ein.
export const onRequest = defineRouteMiddleware((context) => {
	const route = context.locals.starlightRoute;
	const fach = route.id.split('/')[0];
	if (!(fach in faecher)) return;

	// theme.css wählt danach die Akzentfarbe aus
	route.head.push({ tag: 'meta', attrs: { name: 'fach', content: fach } });

	// Seitenleiste: nur das eigene Fach. Zum anderen Fach geht es über die Startseite.
	const name = faecher[fach as keyof typeof faecher];
	route.sidebar = [
		{ type: 'link', label: '← Startseite', href: '/', isCurrent: false, badge: undefined, attrs: {} },
		...route.sidebar.filter((eintrag) => eintrag.label === name),
	];

	// „Vorherige/Nächste Seite“ soll ebenfalls im Fach bleiben
	const { prev, next } = route.pagination;
	route.pagination = {
		prev: prev?.href.startsWith(`/${fach}/`) ? prev : undefined,
		next: next?.href.startsWith(`/${fach}/`) ? next : undefined,
	};
});
