"use client";

// Portal del Postulante: entrada con token (HU-17), un ítem a la vez con timer del servidor (HU-18), guardado de cada
// respuesta (HU-19) y registro de salidas de la pestaña (HU-40). No muestra respuestas correctas ni puntajes.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, TIPOS, type Acceso, type ItemVista, type Respuesta, type Sesion } from "./api";

/** Icono de /icons/<nombre>.svg; toma el color del texto. */
function Icono({ nombre }: { nombre: string }) {
  return <span className="icono" aria-hidden="true" style={{ ["--icono" as string]: `url(/icons/${nombre}.svg)` }} />;
}

const CLAVE = "sfia-rendicion"; // sessionStorage: solo vive en esta pestaña
interface Credencial { token: string; jwt: string; id: string }

const fecha = (iso: string) => new Date(iso).toLocaleString("es-CL", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false });

function reloj(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), seg = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${seg}` : `${m}:${seg}`;
}

function leerCredencial(): Credencial | null {
  try { return JSON.parse(sessionStorage.getItem(CLAVE) ?? "null"); } catch { return null; }
}

export default function Rendicion() {
  const [cred, setCred] = useState<Credencial | null>(leerCredencial);
  const entrar = (c: Credencial) => { sessionStorage.setItem(CLAVE, JSON.stringify(c)); setCred(c); };
  const salir = () => { sessionStorage.removeItem(CLAVE); setCred(null); };
  // Si llega un link con otro token que el guardado en la pestaña, manda el link.
  const delLink = new URLSearchParams(window.location.search).get("token") ?? "";
  if (cred && (!delLink || delLink === cred.token)) return <Prueba cred={cred} alPerderAcceso={salir} />;
  return <Entrada tokenInicial={delLink} alEntrar={entrar} />;
}

// ---------------------------------------------------------------- entrada

function Entrada({ tokenInicial, alEntrar }: { tokenInicial: string; alEntrar: (c: Credencial) => void }) {
  const [token, setToken] = useState(tokenInicial);
  const [acceso, setAcceso] = useState<Acceso | null>(null);
  const [nombre, setNombre] = useState("");
  const [acepta, setAcepta] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const consultar = useCallback(async (t: string) => {
    setError(""); setOcupado(true);
    try { setAcceso(await api<Acceso>("/access", { method: "POST", body: { token: t } })); }
    catch (e) { setAcceso(null); setError((e as Error).message); }
    setOcupado(false);
  }, []);
  useEffect(() => { if (tokenInicial) consultar(tokenInicial); }, [tokenInicial, consultar]);

  const comenzar = async () => {
    setError(""); setOcupado(true);
    try {
      const r = await api<{ access_token: string; session: Sesion }>("/sessions", { method: "POST", body: { token, name: nombre, accept: acepta } });
      alEntrar({ token: token.trim(), jwt: r.access_token, id: r.session.id });
    } catch (e) { setError((e as Error).message); setOcupado(false); }
  };

  return (
    <main className="angosto">
      <header className="marca">Plataforma SFIA · Evaluación técnica</header>
      {!acceso ? (
        <form className="tarjeta" onSubmit={(e) => { e.preventDefault(); consultar(token); }}>
          <h1>Ingresa a tu evaluación</h1>
          <p className="suave">Usa el link que recibiste. Si no funciona, copia aquí tu token.</p>
          <label>Token de acceso
            <input value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primario" disabled={!token.trim() || ocupado}>{ocupado ? "Revisando…" : "Continuar"}</button>
        </form>
      ) : (
        <section className="tarjeta">
          <h1>{acceso.evaluation_name}</h1>
          <p className="suave">Invitación para {acceso.email}</p>
          {acceso.state === "not_started" && <p className="aviso">Todavía no comienza. Se abre el <strong>{fecha(acceso.starts_at)}</strong>.</p>}
          {acceso.state === "closed" && <p className="aviso">El plazo terminó el {fecha(acceso.ends_at)}.</p>}
          {acceso.state === "finished" && <p className="aviso">Ya entregaste esta evaluación. No se puede rendir de nuevo.</p>}
          {acceso.state === "in_progress" && (
            <>
              <p className="aviso">Tienes esta evaluación en curso. El tiempo siguió corriendo.</p>
              <button className="primario" disabled={ocupado} onClick={comenzar}>Continuar donde quedé</button>
            </>
          )}
          {acceso.state === "ready" && (
            <>
              <ul className="datos">
                <li><strong>{acceso.items_count}</strong> preguntas</li>
                <li><strong>{acceso.available_minutes}</strong> minutos{acceso.available_minutes < acceso.duration_minutes ? " (el plazo cierra antes)" : ""}</li>
                <li>Disponible hasta el <strong>{fecha(acceso.ends_at)}</strong></li>
              </ul>
              <h2>Condiciones</h2>
              <ul className="condiciones">
                <li>Tienes <strong>un solo intento</strong>. El tiempo corre desde que comienzas, aunque cierres la página.</li>
                <li>Tus respuestas se guardan solas. Puedes ir y volver entre preguntas.</li>
                <li>Al llegar a cero se entrega lo que tengas.</li>
                <li>Se registra cada vez que cambies de pestaña o de ventana.
                  {acceso.max_focus_losses ? <> A la salida número <strong>{acceso.max_focus_losses}</strong> la evaluación se entrega sola.</> : null}</li>
              </ul>
              <label>Nombre completo
                <input value={nombre} maxLength={120} onChange={(e) => setNombre(e.target.value)} autoComplete="name" />
              </label>
              <label className="check"><input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} /> Acepto las condiciones</label>
              <button className="primario" disabled={ocupado || nombre.trim().length < 3 || !acepta} onClick={comenzar}>{ocupado ? "Comenzando…" : "Comenzar"}</button>
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="enlace" onClick={() => { setAcceso(null); setToken(""); setError(""); }}>Usar otro token</button>
        </section>
      )}
    </main>
  );
}

// ---------------------------------------------------------------- prueba

function Prueba({ cred, alPerderAcceso }: { cred: Credencial; alPerderAcceso: () => void }) {
  const [sesion, setSesion] = useState<Sesion | null>(null);
  const [vista, setVista] = useState<ItemVista | null>(null);
  const [respuesta, setRespuesta] = useState<Respuesta>({});
  const [guardado, setGuardado] = useState<"" | "guardando" | "guardado" | "error">("");
  const [restante, setRestante] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [salida, setSalida] = useState("");
  const limite = useRef(0);                       // instante (reloj local) en que llega a cero, según el servidor
  const cola = useRef<Promise<unknown>>(Promise.resolve()); // los guardados salen de a uno y en orden
  const pendiente = useRef<{ posicion: number; payload: Respuesta } | null>(null);
  const temporizador = useRef<number>(undefined);
  const base = `/sessions/${cred.id}`;

  const sincronizar = useCallback((ms: number) => { limite.current = Date.now() + ms; setRestante(ms); }, []);
  const fallo = useCallback((e: unknown) => {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) alPerderAcceso();
    else setError((e as Error).message);
  }, [alPerderAcceso]);
  const refrescar = useCallback(async () => {
    const s = await api<Sesion>(base, { token: cred.jwt });
    setSesion(s); sincronizar(s.remaining_ms); return s;
  }, [base, cred.jwt, sincronizar]);

  /** Envía ya lo que esté escrito y sin guardar. */
  const vaciar = useCallback(() => {
    window.clearTimeout(temporizador.current);
    const p = pendiente.current;
    if (!p) return cola.current;
    pendiente.current = null;
    cola.current = cola.current.then(async () => {
      try {
        const r = await api<{ answered: boolean; remaining_ms: number }>(`${base}/items/${p.posicion}/response`, { method: "PUT", body: { payload: p.payload }, token: cred.jwt });
        sincronizar(r.remaining_ms); setGuardado("guardado"); setError("");
        setSesion((s) => s && { ...s, items: s.items.map((i) => (i.position === p.posicion ? { ...i, answered: r.answered } : i)) });
      } catch (e) {
        setGuardado("error");
        if (e instanceof ApiError && e.status === 400) await refrescar().catch(fallo); // probablemente ya se entregó
        else { pendiente.current ??= p; fallo(e); }   // sin conexión: se reintenta
      }
    });
    return cola.current;
  }, [base, cred.jwt, fallo, refrescar, sincronizar]);

  const abrir = useCallback(async (posicion: number) => {
    await vaciar();
    try {
      const v = await api<ItemVista>(`${base}/items/${posicion}`, { token: cred.jwt });
      setVista(v); setRespuesta(v.response ?? {}); setGuardado(""); setError(""); sincronizar(v.remaining_ms);
      window.scrollTo(0, 0);
    } catch (e) { if (e instanceof ApiError && e.status === 400) await refrescar().catch(fallo); else fallo(e); }
  }, [base, cred.jwt, fallo, refrescar, sincronizar, vaciar]);

  useEffect(() => {
    refrescar().then((s) => { if (s.status === "in_progress") abrir(s.current_position ?? 1); }).catch(fallo);
  }, [abrir, fallo, refrescar]);

  // Cuenta regresiva: justo antes de cero se guarda lo pendiente y después se pide el cierre al servidor.
  const enCurso = sesion?.status === "in_progress";
  useEffect(() => {
    if (!enCurso) return;
    const t = window.setInterval(() => {
      const ms = limite.current - Date.now();
      setRestante(Math.max(0, ms));
      if (ms <= 1500 && pendiente.current) vaciar();
      if (ms <= -5500) { limite.current = Date.now() + 10000; refrescar().catch(fallo); }
    }, 500);
    return () => window.clearInterval(t);
  }, [enCurso, fallo, refrescar, vaciar]);

  // Salidas de la pestaña o de la ventana (HU-40): se informa al volver, con cuánto duró.
  useEffect(() => {
    if (!enCurso) return;
    let desde: number | null = null;
    const fuera = () => { desde ??= Date.now(); vaciar(); };
    const dentro = async () => {
      if (desde === null || document.hidden) return;
      const ms = Date.now() - desde; desde = null;
      try {
        const s = await api<Sesion>(`${base}/focus`, { method: "POST", body: { away_ms: ms }, token: cred.jwt });
        setSesion(s); sincronizar(s.remaining_ms);
        setSalida(s.max_focus_losses
          ? `Saliste de la evaluación. Llevas ${s.focus_losses} de ${s.max_focus_losses} salidas: a la número ${s.max_focus_losses} se entrega sola.`
          : `Saliste de la evaluación. Quedó registrado (${s.focus_losses}).`);
      } catch { /* si ya se entregó, el próximo refresco lo muestra */ }
    };
    const visibilidad = () => (document.hidden ? fuera() : dentro());
    window.addEventListener("blur", fuera); window.addEventListener("focus", dentro);
    document.addEventListener("visibilitychange", visibilidad);
    return () => {
      window.removeEventListener("blur", fuera); window.removeEventListener("focus", dentro);
      document.removeEventListener("visibilitychange", visibilidad);
    };
  }, [enCurso, base, cred.jwt, sincronizar, vaciar]);

  const cambiar = (nueva: Respuesta, demora: number) => {
    if (!vista) return;
    setRespuesta(nueva); setGuardado("guardando");
    pendiente.current = { posicion: vista.position, payload: nueva };
    window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(vaciar, demora);
  };

  const entregar = async () => {
    setConfirmar(false);
    await vaciar();
    if (pendiente.current) { setError("No se pudo guardar la última respuesta. Revisa tu conexión y vuelve a entregar."); return; }
    try { setSesion(await api<Sesion>(`${base}/finish`, { method: "POST", body: {}, token: cred.jwt })); }
    catch (e) { fallo(e); }
  };

  if (!sesion) return <main className="angosto"><p className="suave">{error || "Cargando…"}</p></main>;
  if (sesion.status !== "in_progress") return <Fin sesion={sesion} />;

  const total = sesion.items.length;
  const respondidas = sesion.items.filter((i) => i.answered).length;
  const n = vista?.position ?? 1;
  return (
    <>
      <div className="cabecera">
        <div><strong>{sesion.evaluation_name}</strong><span className="suave"> · {sesion.participant_name}</span></div>
        <div className="der">
          <span className={`reloj${restante !== null && restante < 60000 ? " urgente" : ""}`} role="timer" aria-label="Tiempo restante">{reloj(restante ?? sesion.remaining_ms)}</span>
          <button className="primario" onClick={() => setConfirmar(true)}>Entregar</button>
        </div>
      </div>
      {salida && <div className="franja" role="alert">{salida} <button className="enlace" onClick={() => setSalida("")}>Entendido</button></div>}
      <main className="prueba">
        <nav className="indice" aria-label="Preguntas">
          <p className="suave">{respondidas} de {total} respondidas</p>
          <div className="numeros">
            {sesion.items.map((i) => (
              <button key={i.position} className={`${i.answered ? "respondida" : ""}${i.position === n ? " actual" : ""}`} aria-current={i.position === n}
                      aria-label={`Pregunta ${i.position}${i.answered ? ", respondida" : ""}`} onClick={() => abrir(i.position)}>{i.position}</button>
            ))}
          </div>
        </nav>
        <section className="tarjeta">
          {vista ? (
            <>
              <p className="suave">Pregunta {n} de {total} · {TIPOS[vista.item.type]}</p>
              <Item key={n} vista={vista} respuesta={respuesta} alCambiar={cambiar} />
              <p className="estado-guardado" aria-live="polite">
                {guardado === "guardando" ? "Guardando…" : guardado === "guardado" ? "✓ Guardado" : guardado === "error" ? "No se pudo guardar; se reintentará al cambiar de pregunta." : ""}
              </p>
              <div className="entre">
                <button disabled={n === 1} onClick={() => abrir(n - 1)}><Icono nombre="volver" />Anterior</button>
                {n < total ? <button className="primario" onClick={() => abrir(n + 1)}>Siguiente<Icono nombre="siguiente" /></button>
                  : <button className="primario" onClick={() => setConfirmar(true)}>Revisar y entregar</button>}
              </div>
            </>
          ) : <p className="suave">Cargando…</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </section>
      </main>
      {confirmar && (
        <div className="fondo" onClick={() => setConfirmar(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Entregar la evaluación" onClick={(e) => e.stopPropagation()}>
            <h2>¿Entregar la evaluación?</h2>
            <ul className="cuadritos-entrega" aria-label="Estado de cada pregunta">
              {sesion.items.map((i) => (
                <li key={i.position} className={i.answered ? "respondida" : "sin-responder"}
                    aria-label={`Pregunta ${i.position}: ${i.answered ? "respondida" : "sin responder"}`}>{i.position}</li>
              ))}
            </ul>
            <p className="leyenda-entrega"><span className="respondida">Respondida</span><span className="sin-responder">Sin responder</span></p>
            <p className="suave">Después de entregar no podrás cambiar nada.</p>
            <div className="entre">
              <button autoFocus onClick={() => setConfirmar(false)}>Seguir respondiendo</button>
              <button className="primario" onClick={entregar}>Entregar</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Item({ vista, respuesta, alCambiar }: { vista: ItemVista; respuesta: Respuesta; alCambiar: (r: Respuesta, demora: number) => void }) {
  const it = vista.item;
  const lista = (titulo: string, valores?: string[] | null) => valores && valores.length > 0 && (
    <><h3>{titulo}</h3><ul>{valores.map((v, k) => <li key={k}>{v}</li>)}</ul></>);
  return (
    <>
      <p className="enunciado">{it.statement}</p>
      {it.type === "single_choice" && (
        <div className="opciones" role="radiogroup" aria-label="Alternativas">
          {it.options!.map((o, k) => (
            <label key={o.id} className={respuesta.option_id === o.id ? "opcion elegida" : "opcion"}>
              <input type="radio" name="opcion" checked={respuesta.option_id === o.id} onChange={() => alCambiar({ option_id: o.id }, 0)} />
              <span className="letra">{String.fromCharCode(65 + k)}</span><span>{o.text}</span>
            </label>
          ))}
        </div>
      )}
      {it.type === "true_false" && (
        <div className="opciones" role="radiogroup" aria-label="Verdadero o falso">
          {[true, false].map((v) => (
            <label key={String(v)} className={respuesta.value === v ? "opcion elegida" : "opcion"}>
              <input type="radio" name="vf" checked={respuesta.value === v} onChange={() => alCambiar({ value: v }, 0)} />
              <span>{v ? "Verdadero" : "Falso"}</span>
            </label>
          ))}
        </div>
      )}
      {it.type === "system_design" && (
        <><p>{it.scenario}</p>{lista("Requisitos funcionales", it.functional_requirements)}{lista("Requisitos no funcionales", it.non_functional_requirements)}{lista("Restricciones", it.constraints)}</>
      )}
      {it.type === "debugging" && (
        <>
          <h3>Código ({it.language})</h3><pre>{it.code}</pre>
          {it.symptom_input && <><h3>Entrada</h3><pre>{it.symptom_input}</pre></>}
          <h3>Resultado esperado</h3><pre>{it.symptom_expected}</pre>
          <h3>Resultado observado</h3><pre>{it.symptom_observed}</pre>
        </>
      )}
      {(it.type === "open_question" || it.type === "system_design" || it.type === "debugging") && (
        <label className="campo">Tu respuesta
          <textarea rows={10} maxLength={20000} value={respuesta.text ?? ""} onChange={(e) => alCambiar({ text: e.target.value }, 900)} />
        </label>
      )}
      {it.type === "coding" && (
        <>
          <p className="suave">Lenguaje: {it.language}. El código no se ejecuta aquí: lo revisa quien te evalúa.</p>
          <pre>{it.function_signature}</pre>
          <label className="campo">Tu código
            <textarea className="codigo" rows={16} maxLength={20000} spellCheck={false} value={respuesta.code ?? it.starter_code ?? ""}
                      onChange={(e) => alCambiar({ code: e.target.value }, 900)} />
          </label>
        </>
      )}
    </>
  );
}

function Fin({ sesion }: { sesion: Sesion }) {
  const motivo = sesion.finish_reason === "timeout" ? "Se acabó el tiempo." : sesion.finish_reason === "focus" ? "Se entregó por superar el máximo de salidas de la pestaña." : "";
  const respondidas = sesion.items.filter((i) => i.answered).length;
  return (
    <main className="angosto">
      <header className="marca">Plataforma SFIA · Evaluación técnica</header>
      <section className="tarjeta">
        <h1>{sesion.status === "abandoned" ? "Evaluación cerrada" : "Evaluación entregada"}</h1>
        {motivo && <p className="aviso">{motivo}</p>}
        <p>{respondidas === 0 ? "No quedó ninguna respuesta registrada." : <>Quedaron guardadas <strong>{respondidas} de {sesion.items.length}</strong> respuestas.</>}</p>
        <p className="suave">Quien te invitó revisará los resultados. Ya puedes cerrar esta página.</p>
      </section>
    </main>
  );
}
