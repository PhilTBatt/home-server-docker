import { render } from "preact";
import type { DevicesMapView, FreshCard, MapLink, MapNode, Span } from "../wall-devices-map.js";

const drawn = new WeakSet<HTMLElement>();

function Strip({ spans, nowPct, label, warm }: { spans: Span[]; nowPct: number | null; label: string; warm: boolean }) {
  return (
    <div class={`dm-strip${warm ? " dm-warm" : ""}`} role="img" aria-label={label}>
      {spans.map((span) => (
        <span key={`${span.l}`} class="dm-seg" style={{ left: `${span.l}%`, width: `${span.w}%` }}></span>
      ))}
      {nowPct === null ? null : <span class="dm-tick" aria-hidden="true" style={{ left: `${nowPct}%` }}></span>}
    </div>
  );
}

function Link({ link }: { link: MapLink }) {
  return (
    <div class={`dm-link${link.on ? " dm-lit" : ""}${link.fresh ? " dm-fresh" : ""}`} aria-hidden="true" style={{ left: `${link.x}px`, top: `${link.y}px`, width: `${link.len}px`, transform: `rotate(${link.deg}deg)` }}>
      {link.packet === null ? null : <span class="dm-packet" style={{ "--dm-len": `${link.len}px`, animationDuration: `${link.packet.seconds}s`, animationDelay: `${link.packet.delay}s` }}></span>}
    </div>
  );
}

function Node({ node, ring }: { node: MapNode; ring: boolean }) {
  const half = node.size / 2;
  const box = { left: `${node.x - half}px`, top: `${node.y - half}px`, width: `${node.size}px`, height: `${node.size}px` };
  return (
    <>
      {ring ? <span class="dm-ring" aria-hidden="true" style={box}></span> : null}
      <span class={`dm-node dm-k-${node.kind} dm-${node.online}${node.fresh ? " dm-fresh" : ""}`} aria-hidden="true" style={box}></span>
    </>
  );
}

function Label({ node, nowPct }: { node: MapNode; nowPct: number | null }) {
  const half = node.size / 2;
  return (
    <div class={`dm-label dm-${node.online}${node.above ? " dm-above" : ""}${node.fresh ? " dm-fresh" : ""}`} aria-label={`${node.name}, ${node.kindWord}, ${node.seen}`} style={{ left: `${node.x - 80}px`, top: `${node.above ? node.y - half - 4 : node.y + half + 4}px` }}>
      <span class="dm-name">{node.name}</span>
      <span class="dm-seen">{node.seen}</span>
      {node.spans === null ? null : <Strip spans={node.spans} nowPct={nowPct} label={node.dayLabel} warm={node.fresh} />}
    </div>
  );
}

function Fresh({ fresh, more, nowPct }: { fresh: FreshCard; more: string; nowPct: number | null }) {
  return (
    <section class="dm-new" aria-label="New on the network">
      <span class="dm-new-kicker">New on the network</span>
      <span class="dm-new-name">{fresh.name}</span>
      <span class="dm-new-line">{fresh.line}</span>
      {fresh.spans === null ? null : <Strip spans={fresh.spans} nowPct={nowPct} label={fresh.dayLabel} warm={true} />}
      {more === "" ? null : <span class="dm-new-more">{more}</span>}
    </section>
  );
}

export function DevicesMap({ view }: { view: DevicesMapView }) {
  const ringKey = view.still || view.fresh === null ? null : view.fresh.key;
  return (
    <>
      <div class="dm-head">
        <span class="dm-here">{view.here}</span>
        <span class="dm-away">{view.away}</span>
      </div>
      <svg class="dm-house" viewBox="0 0 1280 720" aria-hidden="true">
        <path class="dm-house-line" d={view.house}></path>
      </svg>
      {view.links.map((link) => (
        <Link key={link.key} link={link} />
      ))}
      {view.still ? null : <span class="dm-wave" aria-hidden="true" style={{ left: `${view.centre.x - 17}px`, top: `${view.centre.y - 17}px` }}></span>}
      <span class="dm-hub" role="img" aria-label={`${view.centre.name}, in the middle`} style={{ left: `${view.centre.x - 17}px`, top: `${view.centre.y - 17}px` }}></span>
      <span class="dm-hub-name" style={{ left: `${view.centre.x - 70}px`, top: `${view.centre.y + 24}px` }}>{view.centre.name}</span>
      {view.nodes.map((node) => (
        <Node key={node.key} node={node} ring={node.key === ringKey} />
      ))}
      {view.nodes.map((node) => (
        <Label key={node.key} node={node} nowPct={view.nowPct} />
      ))}
      {view.fresh === null ? null : <Fresh fresh={view.fresh} more={view.freshMore} nowPct={view.nowPct} />}
      {view.empty === "" ? null : <p class="dm-empty">{view.empty}</p>}
      <p class={`dm-scout dm-s-${view.scoutState}`}>{view.scout}</p>
      {view.more === "" ? null : <p class="dm-more">{view.more}</p>}
      <span class="dm-guest">{[view.guest, view.dropped].filter((one) => one !== "").join(" ")}</span>
      <p class="dm-note">{view.note}</p>
    </>
  );
}

export function drawDevicesMap(box: HTMLElement, view: DevicesMapView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<DevicesMap view={view} />, box);
}

export function forgetDevicesMap(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
