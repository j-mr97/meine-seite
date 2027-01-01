// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { FAECHER } from './src/kapitel.ts';

// https://astro.build/config
export default defineConfig({
	integrations: [
		starlight({
			title: 'Informatik & Musik',
			// Deutsch als einzige Sprache, ohne /de/ in der Adresse
			locales: { root: { label: 'Deutsch', lang: 'de' } },
			customCss: ['./src/styles/theme.css'],
			routeMiddleware: './src/fach.ts',
			components: {
				Header: './src/components/Kopfzeile.astro',
				Footer: './src/components/Fusszeile.astro',
			},
			// Fächer und Kapitel stehen in src/kapitel.ts. Neue Seiten in einem Kapitelordner erscheinen automatisch.
			sidebar: Object.entries(FAECHER).map(([fach, { name, kapitel }]) => ({
				label: name,
				items: kapitel.filter((k) => !k.fach).map(({ ordner, symbol, titel }) => ({
					label: `${symbol} ${titel}`,
					items: [{ autogenerate: { directory: `${fach}/${ordner}` } }],
				})),
			})),
		}),
	],
});
