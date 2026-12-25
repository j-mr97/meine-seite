// Übersetzt die Meldungen von SQLite in verständliches Deutsch.
const REGELN: [RegExp, (...t: string[]) => string][] = [
	[/^no such table: (.+)/, (t) => `Die Tabelle „${t}“ gibt es nicht. Schau bei 🗂 Tabellen nach.`],
	[/^no such column: (.+?)(?: - .*)?$/, (s) => `Die Spalte „${s}“ gibt es hier nicht. Schreibfehler? Und: Text gehört in einfache Anführungszeichen, z. B. 'queen'.`],
	[/^ambiguous column name: (.+)/, (s) => `„${s}“ gibt es in mehreren Tabellen. Schreib den Tabellennamen davor, z. B. cds.${s.split('.').pop()}.`],
	[/^near "(.+?)": syntax error/s, (w) => `Bei „${w}“ stimmt etwas nicht. Oft liegt der Fehler direkt davor: Komma vergessen oder zu viel? Reihenfolge der Bausteine?`],
	[/^incomplete input/, () => 'Die Abfrage ist noch nicht vollständig.'],
	[/^unrecognized token: "(.*)"?/s, () => 'Da ist ein unerwartetes Zeichen. Fehlt ein Anführungszeichen?'],
	[/^misuse of aggregate/, () => 'COUNT, MIN, MAX … dürfen nicht hinter WHERE stehen. Für Gruppen gibt es HAVING.'],
	[/^HAVING clause on a non-aggregate/, () => 'HAVING braucht vorher ein GROUP BY.'],
	[/^no such function: (.+)/, (f) => `Den Befehl „${f}“ gibt es nicht.`],
	[/readonly database/, () => 'In dieser Datenbank darfst du nur lesen. Nimm SELECT.'],
	[/^CHECK constraint failed: (.+)/, (r) => `Abgelehnt! Die Regel CHECK (${r}) ist verletzt.`],
	[/^UNIQUE constraint failed: (.+)/, (s) => `Abgelehnt! Diesen Wert gibt es in ${s} schon.`],
	[/^NOT NULL constraint failed: (.+)/, (s) => `Abgelehnt! ${s} darf nicht leer sein.`],
	[/^FOREIGN KEY constraint failed/, () => 'Abgelehnt! Der Fremdschlüssel zeigt auf einen Datensatz, den es nicht gibt.'],
	[/^table \S+ has (\d+) columns? but (\d+) values/, (a, b) => `Die Tabelle hat ${a} Spalten, du hast aber ${b} Werte angegeben.`],
];

export function aufDeutsch(meldung: string) {
	for (const [muster, satz] of REGELN) {
		const treffer = meldung.match(muster);
		if (treffer) return satz(...treffer.slice(1));
	}
	return `Fehler: ${meldung}`;
}
