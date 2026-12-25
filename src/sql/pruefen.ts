// Vergleicht das Ergebnis einer Abfrage mit dem der Musterlösung und gibt einen Hinweis.
export type Wert = string | number | null | Uint8Array;
export interface Ergebnis {
	spalten: string[];
	zeilen: Wert[][];
	/** Es gab mehr Zeilen, als eingelesen wurden */
	abgeschnitten: boolean;
}

const text = (zeile: Wert[]) =>
	JSON.stringify(zeile.map((w) => (typeof w === 'number' ? Number(w.toFixed(6)) : w)));
const zahl = (n: number, eins: string, viele: string) => `${n} ${n === 1 ? eins : viele}`;

/** Gibt undefined zurück, wenn alles stimmt, sonst einen Hinweis. */
export function pruefen(ist: Ergebnis, soll: Ergebnis, sortiert: boolean): string | undefined {
	const n = soll.spalten.length;
	// Ausdrücke wie COUNT(*) dürfen heißen, wie sie wollen
	const namen = soll.spalten.map((s) => (/\W/.test(s) ? null : s.toLowerCase()));
	const meine = ist.spalten.map((s) => s.toLowerCase());
	if (meine.length !== n) {
		const liste = namen.every(Boolean) ? `: ${namen.join(', ')}` : '';
		return `Du zeigst ${zahl(meine.length, 'Spalte', 'Spalten')}. Gefragt ${n === 1 ? 'ist 1' : `sind ${n}`}${liste}.`;
	}
	if (n > 1 && namen.every(Boolean) && meine.join() !== namen.join() && [...meine].sort().join() === [...namen].sort().join())
		return `Fast! Die Spalten sollen in dieser Reihenfolge stehen: ${namen.join(', ')}.`;
	const a = ist.zeilen.map(text);
	const b = soll.zeilen.map(text);
	if (ist.abgeschnitten || a.length > b.length)
		return `Das sind zu viele Zeilen (${ist.abgeschnitten ? `über ${a.length}` : a.length} statt ${b.length}).`;
	if (a.length < b.length) return `Da fehlt etwas: Du hast ${zahl(a.length, 'Zeile', 'Zeilen')}, richtig sind ${b.length}.`;
	if ([...a].sort().join() !== [...b].sort().join())
		return a.length === 1 ? 'Der Wert stimmt noch nicht.' : 'Die Anzahl der Zeilen stimmt, der Inhalt noch nicht.';
	if (sortiert && a.join() !== b.join()) return 'Der Inhalt stimmt! Nur die Sortierung noch nicht.';
	const falsch = namen.findIndex((name, i) => name && name !== meine[i]);
	if (falsch >= 0) return `Die Werte stimmen! Nenne die Spalte jetzt noch „${namen[falsch]}“ (mit AS).`;
}
