// Lectura de correos desde texto, CSV o una planilla de Excel (.xlsx), sin librerías: un .xlsx es un zip con XML y el
// navegador ya sabe descomprimir (DecompressionStream).
const CORREO = /[^\s@,;<>"'()]+@[^\s@,;<>"'()]+\.[^\s@,;<>"'()]+/g;
export const esCorreo = (c: string) => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(c);

export const normalizar = (c: string) => c.trim().toLowerCase();
export const sinRepetir = (lista: string[]) => [...new Set(lista.map(normalizar))];

/** Separa un texto (uno o varios correos pegados) en correos candidatos. */
export const separar = (texto: string) => texto.split(/[\s,;]+/).map((c) => c.trim()).filter(Boolean);

async function inflar(datos: Uint8Array): Promise<Uint8Array> {
  const flujo = new Blob([datos as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(flujo).arrayBuffer());
}

/** Textos de las hojas y de las cadenas compartidas de un .xlsx. */
async function textosDeXlsx(buf: ArrayBuffer): Promise<string> {
  const v = new DataView(buf), bytes = new Uint8Array(buf);
  let fin = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error("El archivo no es una planilla de Excel (.xlsx) válida");
  const n = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true), texto = "";
  const dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const metodo = v.getUint16(p + 10, true), tam = v.getUint32(p + 20, true);
    const largoNombre = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true), coment = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const nombre = dec.decode(bytes.subarray(p + 46, p + 46 + largoNombre));
    p += 46 + largoNombre + extra + coment;
    if (nombre !== "xl/sharedStrings.xml" && !/^xl\/worksheets\/[^/]+\.xml$/.test(nombre)) continue;
    const ini = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const crudo = bytes.subarray(ini, ini + tam);
    texto += dec.decode(metodo === 8 ? await inflar(crudo) : crudo) + "\n";
  }
  return texto.replace(/&amp;/g, "&");
}

/** Correos de un archivo .xlsx, .csv o .txt (los correos que encuentre, sin repetir). */
export async function correosDeArchivo(archivo: File): Promise<string[]> {
  const texto = /\.xlsx$/i.test(archivo.name) ? await textosDeXlsx(await archivo.arrayBuffer()) : await archivo.text();
  return sinRepetir(texto.match(CORREO) ?? []);
}
