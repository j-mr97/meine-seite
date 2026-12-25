// Läuft im Hintergrund (Web Worker), damit eine zu große Abfrage nicht die ganze Seite anhält.
// @ts-expect-error sql.js bringt keine TypeScript-Typen mit
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url&no-inline';
import dbUrl from '../vendor/cddb/cddb_schule.db?url&no-inline';
import { pruefen, type Ergebnis } from './pruefen';

const MAX_ZEILEN = 20000;
const ANZEIGE = 200;

const laden = async (url: string) => {
	const antwort = await fetch(url);
	if (!antwort.ok) throw new Error(url);
	return new Uint8Array(await antwort.arrayBuffer());
};
const bereit = Promise.all([laden(wasmUrl), laden(dbUrl)]).then(async ([wasm, daten]) => {
	const SQL = await initSqlJs({ wasmBinary: wasm.buffer });
	const cds = new SQL.Database(daten);
	cds.run('PRAGMA query_only = ON');
	return { SQL, cds };
});
bereit.then(
	() => postMessage({ bereit: true }),
	() => postMessage({ ladefehler: true })
);

/** Führt alle Befehle aus und gibt das letzte Ergebnis zurück. */
function ausfuehren(db: any, sql: string): Ergebnis | undefined {
	let ergebnis: Ergebnis | undefined;
	for (const befehl of db.iterateStatements(sql)) {
		const spalten: string[] = befehl.getColumnNames();
		const zeilen = [];
		let abgeschnitten = false;
		while (befehl.step()) {
			if (zeilen.length === MAX_ZEILEN) {
				abgeschnitten = true;
				break;
			}
			zeilen.push(befehl.get());
		}
		if (spalten.length) ergebnis = { spalten, zeilen, abgeschnitten };
	}
	return ergebnis;
}

onmessage = async ({ data: { sql, loesung, aufbau } }) => {
	const { SQL, cds } = await bereit;
	let db = cds;
	try {
		if (aufbau) {
			// Eigene kleine Datenbank, bei jedem Lauf frisch
			db = new SQL.Database();
			db.run('PRAGMA foreign_keys = ON');
			db.run(aufbau);
		}
		const ergebnis = ausfuehren(db, sql);
		const hinweis =
			loesung && ergebnis ? pruefen(ergebnis, ausfuehren(db, loesung)!, /order\s+by/i.test(loesung)) : undefined;
		postMessage({
			ergebnis: ergebnis && { ...ergebnis, anzahl: ergebnis.zeilen.length, zeilen: ergebnis.zeilen.slice(0, ANZEIGE) },
			hinweis,
			richtig: Boolean(loesung && ergebnis && !hinweis),
		});
	} catch (e) {
		postMessage({ fehler: e instanceof Error ? e.message : String(e) });
	} finally {
		if (db !== cds) db.close();
	}
};
