import type { ComponentChildren } from "preact";
import type { MakerId } from "../makers.js";

const Plate = ({ children }: { children: ComponentChildren }) => (
  <svg class="fg-solid" viewBox="0 0 160 100" fill="none" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
    <path class="fg-solid-plate" d="M80 34 136 62 80 90 24 62Z" />
    <path class="fg-solid-side" d="M24 62v4l56 28 56-28v-4" />
    {children}
  </svg>
);

const body = "fg-solid-body";
const line = "fg-solid-line";
const across = (spokes: number, from: number, to: number) =>
  Array.from({ length: spokes }, (_, at) => {
    const turn = (at / spokes) * Math.PI * 2;
    const [x, y] = [Math.cos(turn), Math.sin(turn) * 0.5];
    return `M${(80 + x * from).toFixed(1)} ${(54 + y * from).toFixed(1)} ${(80 + x * to).toFixed(1)} ${(54 + y * to).toFixed(1)}`;
  }).join("");

const drawings: Readonly<Record<MakerId, ComponentChildren>> = {
  box: (
    <>
      <path class={body} d="M80 22 106 35V60L80 73 54 60V35Z" />
      <path class={line} d="M54 35 80 48 106 35M80 48V73" />
    </>
  ),
  cylinder: (
    <>
      <path class={body} d="M56 30V60A24 11 0 0 0 104 60V30" />
      <ellipse class={body} cx="80" cy="30" rx="24" ry="11" />
    </>
  ),
  sphere: (
    <>
      <circle class={body} cx="80" cy="44" r="24" />
      <ellipse class={line} cx="80" cy="44" rx="24" ry="9" />
    </>
  ),
  cone: (
    <>
      <path class={body} d="M55 62 80 14 105 62A25 11 0 0 1 55 62Z" />
      <path class={line} d="M55 62A25 11 0 0 1 105 62" />
    </>
  ),
  wedge: (
    <>
      <path class={body} d="M54 60 80 73 106 60V32Z" />
      <path class={line} d="M54 60 80 47 106 32M80 73 106 32" />
    </>
  ),
  extrude: (
    <>
      <path class={body} d="M58 48 70 42 90 52 102 46 114 52 90 64Z" />
      <path class={line} d="M58 48V58L90 74V64M114 52V62L90 74" />
    </>
  ),
  text: (
    <>
      <path class={body} d="M62 66 76 26H84L98 66H89L86 57H74L71 66Z" />
      <path class={line} d="M77 48 80 38 83 48Z" />
    </>
  ),
  gear: (
    <>
      <ellipse class={body} cx="80" cy="54" rx="27" ry="13.5" />
      <ellipse class={line} cx="80" cy="54" rx="7" ry="3.5" />
      <path class={line} d={across(14, 27, 34)} />
    </>
  ),
  rack: (
    <>
      <path class={body} d="M46 56 104 27 114 32 56 61Z" />
      <path class={line} d="M56 61V69L114 40V32M50 52v-6l6-3v6M62 46v-6l6-3v6M74 40v-6l6-3v6M86 34v-6l6-3v6" />
    </>
  ),
  ratchet: (
    <>
      <path class={body} d="M80 38 88 42 100 40 100 46 112 50 102 54 104 62 90 62 80 70 72 63 58 64 60 56 48 52 60 48 58 41 72 43Z" />
      <ellipse class={line} cx="80" cy="53" rx="7" ry="3.5" />
    </>
  ),
  cam: (
    <>
      <path class={body} d="M52 56C52 45 66 41 78 43S112 50 112 56 90 70 76 69 52 65 52 56Z" />
      <ellipse class={line} cx="72" cy="56" rx="6" ry="3" />
    </>
  ),
};

export const SolidPicture = ({ id }: { id: MakerId }) => <Plate>{drawings[id]}</Plate>;

export const EmptyBed = () => (
  <Plate>
    <path class="fg-solid-dash" d="M80 45 114 62 80 79 46 62Z" />
    <path class={line} d="M80 57v10M70 62h20" />
  </Plate>
);
