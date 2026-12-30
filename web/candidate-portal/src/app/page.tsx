"use client";

import dynamic from "next/dynamic";

// Todo depende del navegador (token de la URL, almacenamiento de la pestaña, foco): no se prerenderiza.
const Rendicion = dynamic(() => import("../shared/Rendicion"), { ssr: false, loading: () => <p className="centro suave">Cargando…</p> });

export default function Page() { return <Rendicion />; }
