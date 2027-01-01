// Liest Sonic-Pi-Code (eine kleine Auswahl von Ruby) und macht daraus einen Baum.

export class Fehler extends Error {
	zeile: number;
	constructor(text: string, zeile: number) {
		super(text);
		this.zeile = zeile;
	}
}
/** Ein Name mit Doppelpunkt, z. B. :bd_haus */
export class Name {
	n: string;
	constructor(n: string) {
		this.n = n;
	}
	toString() {
		return `:${this.n}`;
	}
}

export interface Block {
	parameter: string[];
	inhalt: Knoten[];
}
export type Knoten = { zeile: number } & (
	| { art: 'wert'; wert: unknown; komma?: boolean }
	| { art: 'text'; teile: (string | Knoten)[] }
	| { art: 'liste'; teile: Knoten[] }
	| { art: 'variable'; name: string }
	| { art: 'setze'; name: string; wert: Knoten }
	| { art: 'rechne'; op: string; a: Knoten; b: Knoten }
	| { art: 'nicht' | 'minus'; a: Knoten }
	| { art: 'wenn'; bedingung: Knoten; dann: Knoten[]; sonst: Knoten[] }
	| { art: 'gruppe'; inhalt: Knoten[] }
	| { art: 'aufruf'; an?: Knoten; name: string; args: Knoten[]; optionen: [string, Knoten][]; block?: Block }
);

type Art = 'zahl' | 'name' | 'text' | 'wort' | 'option' | 'op' | 'neu' | 'ende';
interface Zeichen {
	art: Art;
	v: string;
	zeile: number;
	/** Leerzeichen davor / danach */
	vor: boolean;
	nach: boolean;
}

const MUSTER: [Art | 'leer', RegExp][] = [
	['leer', /[ \t\r]+|#[^\n]*/y],
	['neu', /[\n;]/y],
	['zahl', /\d[\d_]*(\.\d+)?/y],
	['option', /[a-zA-Z_]\w*:(?!:)/y],
	['name', /:[a-zA-Z_]\w*[?!]?/y],
	['text', /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/y],
	['wort', /[a-zA-Z_äöüÄÖÜß][\wäöüÄÖÜß]*[?!]?(?!=)|[a-zA-Z_äöüÄÖÜß][\wäöüÄÖÜß]*/y],
	['op', /\*\*|==|!=|<=|>=|&&|\|\||\.\.|[+\-*/%]=|[-+*/%<>=!?:.,()[\]{}|]/y],
];

function zerlegen(code: string): Zeichen[] {
	const liste: Zeichen[] = [];
	let i = 0;
	let zeile = 1;
	let vor = true;
	while (i < code.length) {
		let gefunden = false;
		for (const [art, muster] of MUSTER) {
			muster.lastIndex = i;
			const treffer = muster.exec(code)?.[0];
			if (!treffer) continue;
			i += treffer.length;
			gefunden = true;
			if (art === 'leer') {
				vor = true;
				break;
			}
			liste.push({ art, v: treffer, zeile, vor, nach: /\s/.test(code[i] ?? ' ') });
			vor = false;
			if (treffer === '\n') {
				zeile++;
				vor = true;
			}
			break;
		}
		if (!gefunden) {
			const z = code[i];
			if (/["'„“”‚‘’]/.test(z)) throw new Fehler('Mit den Anführungszeichen stimmt etwas nicht. Am Anfang und Ende gehört ".', zeile);
			throw new Fehler(`Das Zeichen „${z}“ verstehe ich hier nicht.`, zeile);
		}
	}
	liste.push({ art: 'neu', v: '\n', zeile, vor: true, nach: true }, { art: 'ende', v: '', zeile, vor: true, nach: true });
	return liste;
}

const GESPERRT = new Set(['do', 'end', 'if', 'unless', 'elsif', 'else', 'then', 'and', 'or', 'not', 'true', 'false', 'nil']);
const RANG: Record<string, number> = {
	or: 1, and: 1, '||': 2, '&&': 3, '==': 4, '!=': 4, '<': 5, '>': 5, '<=': 5, '>=': 5, '..': 2.5, '+': 6, '-': 6, '*': 7, '/': 7, '%': 7, '**': 9,
};

export function lesen(code: string, variablen = new Set<string>()): Knoten[] {
	const z = zerlegen(code);
	let i = 0;
	/** In „live_loop :x do“ gehört das do zum vorderen Befehl, nicht zum letzten Wert */
	let ohneDo = false;

	const da = () => z[i];
	const ist = (v: string) => z[i].v === v && z[i].art !== 'text';
	const neueZeilen = () => {
		while (da().art === 'neu') i++;
	};
	const erwarte = (v: string, text: string) => {
		if (!ist(v)) throw new Fehler(text, da().zeile);
		i++;
	};
	const innen = <T>(f: () => T): T => {
		const alt = ohneDo;
		ohneDo = false;
		const wert = f();
		ohneDo = alt;
		return wert;
	};

	function anweisungen(bis: string[], beginn?: { v: string; zeile: number }): Knoten[] {
		const liste: Knoten[] = [];
		for (;;) {
			neueZeilen();
			if (da().art === 'ende') {
				if (!beginn) return liste;
				throw new Fehler(`Hier fehlt ein end: Der Block „${beginn.v}“ wird nicht geschlossen.`, beginn.zeile);
			}
			if (da().art === 'wort' || ist('}')) {
				if (bis.includes(da().v)) return liste;
				if (ist('end')) throw new Fehler('Hier steht ein end zu viel.', da().zeile);
			}
			liste.push(anweisung());
			if (da().art !== 'neu' && !bis.includes(da().v)) {
				const { v, zeile } = da();
				if (v === 'end') throw new Fehler('Hier steht ein end zu viel.', zeile);
				throw new Fehler(v === 'do' ? 'Das do passt hier nicht hin.' : `„${v}“ passt hier nicht. Fehlt davor ein Komma oder eine neue Zeile?`, zeile);
			}
		}
	}

	function anweisung(): Knoten {
		let k = ausdruck();
		while (da().art === 'wort' && (ist('if') || ist('unless'))) {
			const { v, zeile } = z[i++];
			const bedingung = ausdruck();
			k = { art: 'wenn', zeile, bedingung: v === 'if' ? bedingung : { art: 'nicht', a: bedingung, zeile }, dann: [k], sonst: [] };
		}
		return k;
	}

	function ausdruck(rang = 0): Knoten {
		const { art, v, zeile } = da();
		if (art === 'wort' && !GESPERRT.has(v)) {
			const op = z[i + 1];
			if (op.art === 'op' && /^[-+*/%]?=$/.test(op.v)) {
				i += 2;
				neueZeilen();
				const wert = ausdruck();
				const neu: Knoten = op.v === '=' ? wert : { art: 'rechne', op: op.v[0], a: { art: 'variable', name: v, zeile }, b: wert, zeile };
				variablen.add(v);
				return { art: 'setze', name: v, wert: neu, zeile };
			}
		}
		let a = vorzeichen();
		for (;;) {
			const { v: op, art: opArt, zeile: opZeile } = da();
			if (ist('?') && rang === 0) {
				i++;
				const ja = ausdruck();
				erwarte(':', 'Hier fehlt ein Doppelpunkt.');
				const nein = ausdruck();
				a = { art: 'wenn', zeile: opZeile, bedingung: a, dann: [ja], sonst: [nein] };
				continue;
			}
			const r = opArt === 'op' || opArt === 'wort' ? RANG[op] : undefined;
			if (!r || r <= rang) return a;
			i++;
			neueZeilen();
			a = { art: 'rechne', op, a, b: ausdruck(r), zeile: opZeile };
		}
	}

	function vorzeichen(): Knoten {
		const { zeile } = da();
		if (ist('!') || ist('not')) {
			i++;
			return { art: 'nicht', a: vorzeichen(), zeile };
		}
		if (ist('-')) {
			i++;
			return { art: 'minus', a: vorzeichen(), zeile };
		}
		return kette(einfach());
	}

	function kette(k: Knoten): Knoten {
		for (;;) {
			// .choose darf auch am Anfang der nächsten Zeile stehen
			let j = i;
			while (z[j].art === 'neu') j++;
			if (z[j].v === '.' && z[j].art === 'op') {
				i = j + 1;
				const { art, v, zeile } = z[i++];
				if (art !== 'wort') throw new Fehler('Nach dem Punkt fehlt ein Befehl, zum Beispiel .choose', zeile);
				k = aufruf(v, zeile, k);
			} else if (ist('[') && !da().vor) {
				const { zeile } = z[i++];
				const index = innen(() => ausdruck());
				erwarte(']', 'Hier fehlt eine eckige Klammer: ]');
				k = { art: 'aufruf', an: k, name: '[]', args: [index], optionen: [], zeile };
			} else return k;
		}
	}

	function werte(ende?: string): Pick<Knoten & { art: 'aufruf' }, 'args' | 'optionen'> {
		const args: Knoten[] = [];
		const optionen: [string, Knoten][] = [];
		if (ende) neueZeilen();
		while (!ende || !ist(ende)) {
			const { art, v, zeile } = da();
			if (art === 'option') {
				i++;
				neueZeilen();
				optionen.push([v.slice(0, -1), ausdruck()]);
			} else if (art === 'ende' || art === 'neu') throw new Fehler(ende ? `Hier fehlt eine Klammer: ${ende}` : 'Nach dem Komma fehlt noch etwas.', zeile);
			else args.push(ausdruck());
			if (ende) neueZeilen();
			if (!ist(',')) break;
			i++;
			neueZeilen();
		}
		if (ende) erwarte(ende, `Hier fehlt ein Komma oder eine Klammer: ${ende}`);
		return { args, optionen };
	}

	function aufruf(name: string, zeile: number, an?: Knoten): Knoten {
		const k: Knoten & { art: 'aufruf' } = { art: 'aufruf', an, name, args: [], optionen: [], zeile };
		const t = da();
		if (ist('(') && !t.vor) {
			i++;
			Object.assign(k, innen(() => werte(')')));
		} else if (
			t.vor &&
			(['zahl', 'name', 'text', 'option'].includes(t.art) ||
				(t.art === 'wort' && (!GESPERRT.has(t.v) || ['true', 'false', 'nil', 'not'].includes(t.v))) ||
				ist('[') || ist('(') || ist('!') ||
				(ist('-') && !t.nach))
		) {
			const alt = ohneDo;
			ohneDo = true;
			Object.assign(k, werte());
			ohneDo = alt;
		}
		if ((ist('do') && !ohneDo) || ist('{')) {
			const { v, zeile: beginn } = z[i++];
			const ende = v === 'do' ? 'end' : '}';
			const parameter: string[] = [];
			if (ist('|')) {
				i++;
				while (!ist('|')) {
					const p = z[i++];
					if (p.art === 'wort') parameter.push(p.v);
					else if (p.v !== ',') throw new Fehler('Zwischen den beiden | stehen nur Namen.', p.zeile);
				}
				i++;
				parameter.forEach((p) => variablen.add(p));
			}
			k.block = { parameter, inhalt: innen(() => anweisungen([ende], { v: `${an ? '.' : ''}${name} ${v}`, zeile: beginn })) };
			i++;
		}
		return k;
	}

	function wenn(zeile: number, umkehren: boolean): Knoten {
		const bedingung = innen(() => ausdruck());
		if (ist('then')) i++;
		const dann = innen(() => anweisungen(['elsif', 'else', 'end'], { v: 'if', zeile }));
		let sonst: Knoten[] = [];
		const { v, zeile: weiter } = z[i++];
		if (v === 'elsif') sonst = [wenn(weiter, false)];
		else if (v === 'else') {
			sonst = innen(() => anweisungen(['end'], { v: 'else', zeile: weiter }));
			i++;
		}
		return { art: 'wenn', zeile, bedingung: umkehren ? { art: 'nicht', a: bedingung, zeile } : bedingung, dann, sonst };
	}

	function einfach(): Knoten {
		const { art, v, zeile } = z[i++];
		switch (art) {
			case 'zahl':
				return { art: 'wert', wert: Number(v.replaceAll('_', '')), komma: v.includes('.'), zeile };
			case 'name':
				return { art: 'wert', wert: new Name(v.slice(1)), zeile };
			case 'text': {
				const text = v.slice(1, -1);
				if (v[0] === "'") return { art: 'wert', wert: text, zeile };
				const teile = text.split(/#\{([^}]*)\}/).map((t, n) => (n % 2 ? lesen(t, variablen)[0] : t.replaceAll('\\n', '\n').replaceAll('\\"', '"')));
				return { art: 'text', teile: teile.filter((t) => t !== undefined), zeile };
			}
			case 'option':
				throw new Fehler(`„${v}“ passt hier nicht. Fehlt davor ein Komma?`, zeile);
			case 'neu':
			case 'ende':
				i--;
				throw new Fehler('Hier fehlt noch etwas am Ende der Zeile.', zeile);
			case 'wort':
				if (v === 'true' || v === 'false') return { art: 'wert', wert: v === 'true', zeile };
				if (v === 'nil') return { art: 'wert', wert: null, zeile };
				if (v === 'if' || v === 'unless') return wenn(zeile, v === 'unless');
				if (GESPERRT.has(v)) throw new Fehler(`„${v}“ passt hier nicht.`, zeile);
				if (variablen.has(v) && !(ist('(') && !da().vor)) return { art: 'variable', name: v, zeile };
				return aufruf(v, zeile);
		}
		if (v === '(') {
			const inhalt = innen(() => {
				neueZeilen();
				const a = anweisung();
				neueZeilen();
				return [a];
			});
			erwarte(')', 'Hier fehlt eine Klammer: )');
			return { art: 'gruppe', inhalt, zeile };
		}
		if (v === '[') return { art: 'liste', teile: innen(() => werte(']')).args, zeile };
		throw new Fehler(`„${v}“ passt hier nicht.`, zeile);
	}

	return anweisungen([]);
}
