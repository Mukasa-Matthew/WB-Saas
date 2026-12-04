import React, { useId } from "react";
import "./pairy.css";

/** Plain global class names (the app's CSS pipeline treats every .css file as global, so no CSS modules). */
const styles = { wave: "pairy-wave", float: "pairy-float", blink: "pairy-blink", glow: "pairy-glow", pop: "pairy-pop", panelIn: "pairy-panelIn", panelOut: "pairy-panelOut" } as const;

/** Gradient ids must be unique per drawing (several Pairys share a page) and valid inside url(#…). */
function useIds() {
  const base = useId().replace(/[^a-zA-Z0-9]/g, "");
  const id = (name: string) => `pairy${base}${name}`;
  return { id, url: (name: string) => `url(#${id(name)})` };
}

function Defs({ id }: { id: (n: string) => string }) {
  return (
    <defs>
      <linearGradient id={id("shell")} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset=".55" stopColor="#EEF2F7" /><stop offset="1" stopColor="#CBD5E1" /></linearGradient>
      <linearGradient id={id("side")} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ffffff" stopOpacity="0" /><stop offset="1" stopColor="#94A3B8" stopOpacity=".35" /></linearGradient>
      <linearGradient id={id("visor")} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1B2F52" /><stop offset=".6" stopColor="#0A1830" /><stop offset="1" stopColor="#050D1C" /></linearGradient>
      <linearGradient id={id("pod")} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3B82F6" /><stop offset="1" stopColor="#1E3A8A" /></linearGradient>
      <linearGradient id={id("hand")} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#D5DEE9" /></linearGradient>
      <radialGradient id={id("eye")}><stop offset="0" stopColor="#E0FFFC" /><stop offset=".45" stopColor="#5EEAD4" /><stop offset="1" stopColor="#14B8A6" stopOpacity="0" /></radialGradient>
      <radialGradient id={id("tip")}><stop offset="0" stopColor="#E0F2FE" /><stop offset=".5" stopColor="#38BDF8" /><stop offset="1" stopColor="#0284C7" stopOpacity="0" /></radialGradient>
      <radialGradient id={id("floor")}><stop offset="0" stopColor="#000" stopOpacity=".45" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
    </defs>
  );
}

/** Pairy's head: antenna, ear pods, glossy shell, glass visor, glowing eyes and smile (200×180 units). */
function Head({ url }: { url: (n: string) => string }) {
  return (
    <g>
      <line x1="100" y1="30" x2="100" y2="50" stroke="#CBD5E1" strokeWidth="7" strokeLinecap="round" />
      <circle cx="100" cy="24" r="14" fill={url("tip")} className={styles.glow} />
      <circle cx="100" cy="24" r="6.5" fill="#7DD3FC" />
      <rect x="18" y="82" width="24" height="46" rx="12" fill={url("pod")} />
      <rect x="158" y="82" width="24" height="46" rx="12" fill={url("pod")} />
      <rect x="32" y="46" width="136" height="118" rx="52" fill={url("shell")} />
      <rect x="32" y="46" width="136" height="118" rx="52" fill={url("side")} />
      <ellipse cx="76" cy="62" rx="30" ry="8" fill="#fff" opacity=".9" />
      <rect x="48" y="72" width="104" height="70" rx="32" fill={url("visor")} />
      <path d="M62 82 Q 100 70 138 82" stroke="#ffffff" strokeOpacity=".16" strokeWidth="7" fill="none" strokeLinecap="round" />
      <g className={styles.blink}><circle cx="78" cy="104" r="17" fill={url("eye")} opacity=".55" /><rect x="70" y="94" width="16" height="20" rx="8" fill="#5EEAD4" /><rect x="73" y="97" width="5" height="6" rx="2.5" fill="#E0FFFC" /></g>
      <g className={styles.blink}><circle cx="122" cy="104" r="17" fill={url("eye")} opacity=".55" /><rect x="114" y="94" width="16" height="20" rx="8" fill="#5EEAD4" /><rect x="117" y="97" width="5" height="6" rx="2.5" fill="#E0FFFC" /></g>
      <path d="M88 124 Q 100 133 112 124" stroke="#5EEAD4" strokeWidth="5" fill="none" strokeLinecap="round" />
    </g>
  );
}

/** Pairy's face only: used as the chat avatar and in the panel header. */
export function PairyFace({ className }: { className?: string }) {
  const { id, url } = useIds();
  return (
    <svg viewBox="0 0 200 180" className={className} aria-hidden="true" focusable="false">
      <Defs id={id} />
      <Head url={url} />
    </svg>
  );
}

/** The whole robot, floating and waving: the corner button. */
export function PairyFull({ className }: { className?: string }) {
  const { id, url } = useIds();
  return (
    <svg viewBox="0 0 260 320" className={className} aria-hidden="true" focusable="false">
      <Defs id={id} />
      <ellipse cx="130" cy="304" rx="70" ry="10" fill={url("floor")} />
      <g className={styles.float}>
        <rect x="74" y="182" width="112" height="96" rx="40" fill={url("shell")} />
        <rect x="74" y="182" width="112" height="96" rx="40" fill={url("side")} />
        <rect x="96" y="204" width="68" height="44" rx="16" fill={url("visor")} />
        <circle cx="130" cy="226" r="11" fill="none" stroke="#38BDF8" strokeWidth="3.5" className={styles.glow} />
        <path d="M124 223 a8 8 0 0 1 12 0" stroke="#7DD3FC" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <circle cx="130" cy="229" r="2.2" fill="#7DD3FC" />
        <rect x="52" y="196" width="26" height="64" rx="13" fill={url("shell")} transform="rotate(10 65 200)" />
        <rect x="46" y="246" width="24" height="7" rx="3.5" fill={url("pod")} />
        <circle cx="58" cy="263" r="13" fill={url("hand")} stroke="#94A3B8" strokeWidth="1.5" />
        <g className={styles.wave} data-pairy-arm="">
          <rect x="186" y="128" width="26" height="74" rx="13" fill={url("shell")} transform="rotate(28 199 200)" />
          <g transform="translate(222 120)">
            <rect x="-13" y="12" width="26" height="8" rx="4" fill={url("pod")} />
            <rect x="-15" y="-16" width="30" height="32" rx="13" fill={url("hand")} stroke="#94A3B8" strokeWidth="1.5" />
            <rect x="-14" y="-30" width="7" height="18" rx="3.5" fill={url("hand")} stroke="#94A3B8" strokeWidth="1.5" />
            <rect x="-5" y="-33" width="7" height="20" rx="3.5" fill={url("hand")} stroke="#94A3B8" strokeWidth="1.5" />
            <rect x="4" y="-30" width="7" height="18" rx="3.5" fill={url("hand")} stroke="#94A3B8" strokeWidth="1.5" />
            <rect x="12" y="-14" width="7" height="15" rx="3.5" fill={url("hand")} stroke="#94A3B8" strokeWidth="1.5" transform="rotate(35 15 -6)" />
          </g>
        </g>
        <g transform="translate(30 10)"><Head url={url} /></g>
      </g>
    </svg>
  );
}

export const pairyStyles = styles;
