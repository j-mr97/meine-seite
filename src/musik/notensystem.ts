// Zeichnet Noten im Violin- oder Bassschlüssel.
import { HOEHE, mitVorzeichen } from './theorie';
import { ZEICHEN } from './zeichen';

export type Schluessel = 'violin' | 'bass';

/** stufe: fortlaufende Nummer der Stammtöne, eingestrichenes C = 28. vorzeichen: 1 Kreuz, -1 b */
export interface Note {
	stufe: number;
	vorzeichen?: number;
}

/** Unterste Linie: E im Violinschlüssel, G im Bassschlüssel */
export const UNTERSTE = { violin: 30, bass: 18 };

export const notenname = ({ stufe, vorzeichen = 0 }: Note) => mitVorzeichen(stufe % 7, vorzeichen);
export const notenhoehe = ({ stufe, vorzeichen = 0 }: Note) =>
	(Math.floor(stufe / 7) + 1) * 12 + HOEHE[stufe % 7] + vorzeichen;

/** Ohne "namen" verrät auch die Beschreibung für Vorlesehilfen den Ton nicht, sondern nur seine Lage. */
export function systemSvg(schluessel: Schluessel, noten: Note[], namen = false) {
	const unten = 82;
	const abstand = noten.length > 1 ? 30 : 60;
	const breite = 62 + noten.length * abstand;
	const hoehe = namen ? 138 : 122;
	let teile = '';
	for (let i = 0; i < 5; i++) teile += `<path d="M0 ${unten - i * 10 - 0.5}H${breite}v1H0z"/>`;
	teile += `<path transform="translate(6 ${unten - (schluessel === 'violin' ? 10 : 30)})" d="${ZEICHEN[schluessel]}"/>`;

	const lagen = noten.map((note, i) => {
		const lage = note.stufe - UNTERSTE[schluessel];
		const x = 56 + (i + 0.5) * abstand;
		const y = unten - lage * 5;
		const hilfslinie = (l: number) => `<path d="M${x - 11} ${unten - l * 5 - 0.6}h22v1.2h-22z"/>`;
		for (let l = -2; l >= lage; l -= 2) teile += hilfslinie(l);
		for (let l = 10; l <= lage; l += 2) teile += hilfslinie(l);
		teile += `<ellipse cx="${x}" cy="${y}" rx="6.4" ry="4.6" transform="rotate(-20 ${x} ${y})"/>`;
		teile += lage < 4 ? `<path d="M${x + 5} ${y - 34}h1.3v33h-1.3z"/>` : `<path d="M${x - 6.3} ${y + 1}h1.3v33h-1.3z"/>`;
		if (note.vorzeichen)
			teile += `<path transform="translate(${x - 20} ${y})" d="${ZEICHEN[note.vorzeichen > 0 ? 'kreuz' : 'b']}"/>`;
		if (namen)
			teile += `<text x="${x}" y="${hoehe - 6}" text-anchor="middle" font-size="14" font-weight="700">${notenname(note)}</text>`;
		if (lage < 0 || lage > 8) return lage < 0 ? 'unter den Linien' : 'über den Linien';
		return lage % 2 ? `im ${(lage + 1) / 2}. Zwischenraum von unten` : `auf der ${lage / 2 + 1}. Linie von unten`;
	});
	const titel = `${schluessel === 'violin' ? 'Violinschlüssel' : 'Bassschlüssel'}: ${
		namen ? noten.map(notenname).join(', ') : `Note ${lagen.join(', ')}`
	}`;
	return `<svg viewBox="0 0 ${breite} ${hoehe}" width="${breite}" height="${hoehe}" role="img" aria-label="${titel}" fill="currentColor">${teile}</svg>`;
}
