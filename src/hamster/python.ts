// Führt Python-Code mit Skulpt aus und zeichnet alle Aktionen des Hamsters auf.
// Die Anzeige spielt die Aufzeichnung danach Schritt für Schritt ab.
import skulptUrl from '../vendor/skulpt/skulpt.min.js?url&no-inline';
import stdlibUrl from '../vendor/skulpt/skulpt-stdlib.js?url&no-inline';
import { hamsterBefehle, HamsterFehler, type Welt, type Zustand } from './welt';

export type Ereignis = { zustand: Zustand } | { ausgabe: string };
export interface Lauf {
	ereignisse: Ereignis[];
	fehler?: { text: string; zeile?: number };
}

const MAX_EREIGNISSE = 3000;
const MAX_MILLISEKUNDEN = 3000;

// Skulpt hat keine TypeScript-Typen
declare const Sk: any;

let geladen: Promise<void> | undefined;

function skript(src: string) {
	return new Promise<void>((fertig, fehler) => {
		const element = document.createElement('script');
		element.src = src;
		element.onload = () => fertig();
		element.onerror = () => fehler(new Error('Python konnte nicht geladen werden.'));
		document.head.append(element);
	});
}

/** Lädt Python erst, wenn es gebraucht wird. */
export function pythonLaden() {
	geladen ??= skript(skulptUrl)
		.then(() => skript(stdlibUrl))
		.catch((fehler) => {
			geladen = undefined;
			throw fehler;
		});
	return geladen;
}

export async function ausfuehren(code: string, welt: Welt): Promise<Lauf> {
	await pythonLaden();
	const ereignisse: Ereignis[] = [];
	let abbruch: string | undefined;

	const aufzeichnen = (e: Ereignis) => {
		if (ereignisse.length >= MAX_EREIGNISSE) {
			abbruch = `Nach ${MAX_EREIGNISSE} Schritten angehalten. Läuft hier eine Endlosschleife?`;
			throw new Sk.builtin.SystemExit(abbruch);
		}
		ereignisse.push(e);
	};

	Sk.configure({
		__future__: Sk.python3,
		output: (text: string) => aufzeichnen({ ausgabe: text }),
		read: (datei: string) => {
			const inhalt = Sk.builtinFiles?.files[datei];
			if (inhalt === undefined) throw new Error(`Datei nicht gefunden: ${datei}`);
			return inhalt;
		},
		execLimit: MAX_MILLISEKUNDEN,
	});
	Sk.execStart = new Date();

	const befehle = hamsterBefehle(welt, (zustand) => aufzeichnen({ zustand }));
	for (const [name, funktion] of Object.entries(befehle)) {
		Sk.builtins[name] = new Sk.builtin.func((...argumente: unknown[]) => {
			if (argumente.length) throw new Sk.builtin.RuntimeError(`Die Klammern von ${name}() bleiben leer.`);
			try {
				const antwort = funktion();
				if (typeof antwort === 'boolean') return new Sk.builtin.bool(antwort);
				if (typeof antwort === 'number') return new Sk.builtin.int_(antwort);
				return Sk.builtin.none.none$;
			} catch (e) {
				if (e instanceof HamsterFehler) throw new Sk.builtin.RuntimeError(e.message);
				throw e;
			}
		});
	}

	try {
		Sk.importMainWithBody('<stdin>', false, code, false);
		return { ereignisse };
	} catch (e: any) {
		if (abbruch) return { ereignisse, fehler: { text: abbruch } };
		return { ereignisse, fehler: { text: uebersetzen(e), zeile: e?.traceback?.[0]?.lineno } };
	}
}

/** Macht aus den englischen Python-Meldungen kurze deutsche Hinweise. */
function uebersetzen(e: any): string {
	const art: string = e?.tp$name ?? '';
	const text: string = e?.args?.v?.[0]?.v?.toString() ?? String(e);
	switch (art) {
		case 'RuntimeError':
			return text;
		case 'TimeLimitError':
		case 'TimeoutError':
			return 'Das Programm läuft zu lange. Hast du eine Endlosschleife gebaut?';
		case 'NameError': {
			const name = text.match(/'(.+?)'/)?.[1];
			return `Python kennt „${name ?? '?'}“ nicht. Prüfe die Schreibweise, auch Groß- und Kleinschreibung.`;
		}
		case 'IndexError':
			return 'Dieses Fach gibt es in der Liste nicht. (IndexError: list index out of range)';
		case 'UnboundLocalError':
			return 'Diese Variable hat noch keinen Wert. Gib ihr zuerst einen Startwert.';
		case 'IndentationError':
			return 'Die Einrückung stimmt nicht. Zusammengehörige Zeilen müssen gleich weit eingerückt sein.';
		case 'SyntaxError':
			return 'Python versteht diese Stelle nicht. Prüfe Klammern, Doppelpunkt und Einrückung.';
		default:
			return art ? `${art}: ${text}` : text;
	}
}
