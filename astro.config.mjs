// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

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
			// Neue Dateien in einem Ordner mit "autogenerate" erscheinen automatisch in der Seitenleiste
			sidebar: [
				{
					label: 'Informatik',
					items: [
						{
							label: '🐹 Programmieren mit dem Hamster',
							items: [{ autogenerate: { directory: 'informatik/hamster' } }],
						},
						{ label: '🗄️ Datenbanken', items: [{ autogenerate: { directory: 'informatik/datenbanken' } }] },
					],
				},
				{
					label: 'Musik',
					items: [
						{ label: '📖 Musiktheorie', items: [{ autogenerate: { directory: 'musik/musiktheorie' } }] },
						{ label: '🎸 GarageBand', items: [{ autogenerate: { directory: 'musik/garageband' } }] },
					],
				},
			],
		}),
	],
});
