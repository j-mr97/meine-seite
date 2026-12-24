// Rhythmen aufschreiben, zeichnen und abspielen.
//
// Ein Takt ist ein Text mit Längen in Sechzehnteln: 16 Ganze, 8 Halbe, 4 Viertel, 2 Achtel, 1 Sechzehntel,
// 12 und 6 punktierte Halbe und Viertel. Ein p davor bedeutet Pause. Beispiel: "4 p4 2 2 4"
import { haltenderTon, klick, neueWiedergabe } from './klang';

const NAMEN: Record<number, string> = {
	16: 'Ganze', 12: 'punktierte Halbe', 8: 'Halbe', 6: 'punktierte Viertel', 4: 'Viertel', 2: 'Achtel', 1: 'Sechzehntel',
};

export const lesen = (takt: string) =>
	takt.split(' ').map((t) => ({ pause: t[0] === 'p', dauer: Number(t.replace('p', '')) }));

export const inWorten = (takt: string) =>
	lesen(takt).map(({ pause, dauer }) => NAMEN[dauer] + (pause ? 'pause' : '')).join(', ');

/** Zeichnet den Takt als SVG auf eine Linie. */
export function taktSvg(takt: string) {
	const LINIE = 46;
	const HALS = 14;
	let teile = '';
	let x = 20;
	let zeit = 0;
	let gruppe: { x: number; dauer: number; schlag: number }[] = [];

	const gruppeZeichnen = () => {
		if (gruppe.length === 1) {
			const [n] = gruppe;
			for (let i = 0; i < (n.dauer === 1 ? 2 : 1); i++) {
				teile += `<path d="M${n.x} ${HALS + i * 7}c0 9 10 10 7 21 0-8-7-9-7-13z"/>`;
			}
		} else if (gruppe.length > 1) {
			const [a, z] = [gruppe[0].x, gruppe[gruppe.length - 1].x];
			teile += `<path d="M${a - 0.8} ${HALS}H${z + 0.8}v4.5H${a - 0.8}z"/>`;
			if (gruppe.every((n) => n.dauer === 1)) teile += `<path d="M${a - 0.8} ${HALS + 7}H${z + 0.8}v4.5H${a - 0.8}z"/>`;
		}
		gruppe = [];
	};

	for (const { pause, dauer } of lesen(takt)) {
		const schlag = Math.floor(zeit / 4);
		const balken = !pause && dauer <= 2;
		if (!balken || (gruppe.length && gruppe[0].schlag !== schlag)) gruppeZeichnen();
		if (pause) {
			if (dauer === 16) teile += `<path d="M${x - 7} ${LINIE}h14v5h-14z"/>`;
			else if (dauer === 8) teile += `<path d="M${x - 7} ${LINIE - 5}h14v5h-14z"/>`;
			else if (dauer === 4)
				teile += `<path d="M${x - 3} ${LINIE - 17}l8 10c-4 4-4 7 1 13-6-3-9 1-4 8-9-4-9-12-1-12l-6-7c4-4 5-7 2-12z"/>`;
			else
				teile += `<circle cx="${x - 4}" cy="${LINIE - 6}" r="3"/><path d="M${x - 4} ${LINIE - 4}c4 1 7-1 9-5l-6 19" fill="none" stroke="currentColor" stroke-width="1.8"/>`;
		} else {
			const hohl = dauer >= 8;
			teile += hohl
				? `<ellipse cx="${x}" cy="${LINIE}" rx="6.2" ry="4.2" transform="rotate(-20 ${x} ${LINIE})" fill="none" stroke="currentColor" stroke-width="2.4"/>`
				: `<ellipse cx="${x}" cy="${LINIE}" rx="7" ry="5" transform="rotate(-20 ${x} ${LINIE})"/>`;
			if (dauer < 16) teile += `<path d="M${x + 5.6} ${HALS}h1.6V${LINIE - 2}h-1.6z"/>`;
			if (dauer === 12 || dauer === 6) teile += `<circle cx="${x + 13}" cy="${LINIE - 5}" r="2.2"/>`;
			if (balken) gruppe.push({ x: x + 6.4, dauer, schlag });
		}
		x += { 16: 70, 12: 58, 8: 46, 6: 42, 4: 34, 2: 25, 1: 18 }[dauer] ?? 30;
		zeit += dauer;
	}
	gruppeZeichnen();
	return `<svg viewBox="0 0 ${x} 66" width="${x}" height="66" role="img" aria-label="${inWorten(takt)}" fill="currentColor"><path d="M0 ${LINIE - 0.6}H${x}v1.2H0z" opacity=".45"/>${teile}</svg>`;
}

/** Spielt den Takt mit Metronom. Gibt die Länge in Sekunden zurück. */
export function taktSpielen(takt: string, bpm: number, einzaehlen: boolean) {
	const schlag = 60 / bpm;
	const start = neueWiedergabe();
	const beginn = start + (einzaehlen ? 4 * schlag : 0);
	const laenge = lesen(takt).reduce((s, n) => s + n.dauer, 0) / 4;
	const klicks = laenge + (einzaehlen ? 4 : 0);
	for (let i = 0; i < klicks; i++) klick(start + i * schlag, i % 4 === 0);
	let zeit = 0;
	for (const { pause, dauer } of lesen(takt)) {
		if (!pause) haltenderTon(67, beginn + (zeit / 4) * schlag, (dauer / 4) * schlag);
		zeit += dauer;
	}
	return klicks * schlag;
}
