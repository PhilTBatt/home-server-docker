const latin = "nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml".split(" ");
const loose = new Map<string, number>([...latin.map((name, i): [string, number] => [name, 160 + i]), ["amp", 38], ["AMP", 38], ["lt", 60], ["LT", 60], ["gt", 62], ["GT", 62], ["quot", 34], ["QUOT", 34], ["COPY", 169], ["REG", 174]]);
const strict = new Map<string, number>([["apos", 39], ["hellip", 8230], ["mldr", 8230], ["mdash", 8212], ["ndash", 8211], ["horbar", 8213], ["lsquo", 8216], ["rsquo", 8217], ["sbquo", 8218], ["ldquo", 8220], ["rdquo", 8221], ["bdquo", 8222], ["bull", 8226], ["bullet", 8226], ["trade", 8482], ["TRADE", 8482], ["euro", 8364], ["ensp", 8194], ["emsp", 8195], ["thinsp", 8201], ["hairsp", 8202], ["numsp", 8199], ["puncsp", 8200], ["zwnj", 8204], ["zwj", 8205], ["lrm", 8206], ["rlm", 8207], ["ZeroWidthSpace", 8203], ["NoBreak", 8288], ["NonBreakingSpace", 160], ["NewLine", 10], ["Tab", 9], ["larr", 8592], ["uarr", 8593], ["rarr", 8594], ["darr", 8595], ["harr", 8596], ["rArr", 8658], ["check", 10003], ["cross", 10007], ["star", 9734], ["starf", 9733], ["hearts", 9829], ["phone", 9742], ["infin", 8734], ["ne", 8800], ["le", 8804], ["ge", 8805], ["asymp", 8776], ["minus", 8722], ["sdot", 8901], ["loz", 9674], ["OElig", 338], ["oelig", 339], ["Scaron", 352], ["scaron", 353], ["Yuml", 376], ["fnof", 402], ["circ", 710], ["tilde", 732], ["dagger", 8224], ["Dagger", 8225], ["permil", 8240], ["prime", 8242], ["Prime", 8243], ["lsaquo", 8249], ["rsaquo", 8250], ["oline", 8254], ["frasl", 8260], ["colon", 58], ["semi", 59], ["sol", 47], ["bsol", 92], ["comma", 44], ["period", 46], ["lpar", 40], ["rpar", 41], ["lsqb", 91], ["lbrack", 91], ["rsqb", 93], ["rbrack", 93], ["lcub", 123], ["rcub", 125], ["lbrace", 123], ["rbrace", 125], ["verbar", 124], ["vert", 124], ["commat", 64], ["num", 35], ["lowbar", 95], ["hyphen", 8208], ["dash", 8208], ["excl", 33], ["percnt", 37], ["quest", 63], ["equals", 61], ["dollar", 36], ["ast", 42], ["plus", 43], ["Hat", 94], ["grave", 96], ["fflig", 64256], ["filig", 64257], ["fllig", 64258]]);
const windows = [8364, 129, 8218, 402, 8222, 8230, 8224, 8225, 710, 8240, 352, 8249, 338, 141, 381, 143, 144, 8216, 8217, 8220, 8221, 8226, 8211, 8212, 732, 8482, 353, 8250, 339, 157, 382, 376];

function numbered(point: number): string {
  if (point >= 128 && point < 160) return String.fromCodePoint(windows[point - 128]);
  return !Number.isFinite(point) || point === 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff) ? "\ufffd" : String.fromCodePoint(point);
}

export function withoutEntities(text: string, inAttribute = false): string {
  if (!text.includes("&")) return text;
  return text.replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([A-Za-z][A-Za-z0-9]{1,31}))(;?)/g, (whole, decimal: string | undefined, hex: string | undefined, name: string | undefined, end: string) => {
    if (decimal !== undefined) return numbered(Number(decimal));
    if (hex !== undefined) return numbered(hex.replace(/^0+/, "").length > 6 ? Number.NaN : parseInt(hex, 16));
    const point = end === ";" ? (loose.get(name ?? "") ?? strict.get(name ?? "")) : inAttribute ? undefined : loose.get(name ?? "");
    return point === undefined ? whole : String.fromCodePoint(point);
  });
}
