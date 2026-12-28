import { omniWheel, printDesign, prints, rover } from "./rover.js";
import type { Source, Thing } from "./shelf.js";

const bambu: Source = { title: "Gaps and fits measured on a Bambu A1 Mini, a 0.4 mm nozzle and PLA (University of Michigan)", url: "https://deepblue.lib.umich.edu/data/downloads/8s45qb25h?locale=fr" };
const screwHoles: Source = { title: "Hole sizes for screws straight into printed PLA (MakerWorld)", url: "https://makerworld.com/en/community/post/1182854" };
const omniPatent: Source = { title: "Omni wheels: how many rollers and rows, and how far one row is turned from the next (US 7,980,335)", url: "https://patents.google.com/patent/US7980335" };
const omniProfile: Source = { title: "Why a roller's side is a slice of the wheel's own circle (ICCAS 2003)", url: "https://koreascience.kr/article/CFKO200333239336642.pdf" };
const motorSources: readonly Source[] = [
  { title: "FS90R turning servo: the maker's sheet", url: "https://www.mouser.com/datasheet/2/737/FS90R_V2_0_specs-1915423.pdf" },
  { title: "FS90R: the earlier sheet, with its spline and ear holes", url: "https://www.pololu.com/file/0J1867/FS90R.pdf" },
  { title: "Yellow TT gear motor: a drawing with its sizes", url: "https://cdn-shop.adafruit.com/product-files/3777/3777_diagram.jpg" },
  { title: "Yellow gear motor with one shaft: Kitronik's sheet", url: "https://resources.kitronik.co.uk/pdf/2547-yellow-right-angled-geared-hobby-motor-datasheet.pdf" },
  { title: "N20 gear motor: a drawing with its sizes (Pololu)", url: "https://www.pololu.com/file/0J949/micro-metal-gearmotors-dimensions.pdf" },
  { title: "28BYJ-48 stepper: its sheet", url: "https://microcontroller-course.web.cern.ch/Project_Material/resources/stepd-01-data-sheet-1143075.pdf" },
];
const partSources: readonly Source[] = [
  { title: "HC-SR04 distance sensor: its sizes", url: "https://digsys.upc.edu/csd/units/TIMER/HC_SR04_Ultrasonic.pdf" },
  { title: "Small SG90 servo: a drawing with its sizes", url: "https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf" },
  { title: "Flat box for four AA cells: its sizes", url: "https://pololu.com/product/1153/specs" },
];

const sourcesOf: Readonly<Record<string, readonly Source[]>> = {
  "wheel-rollers": [bambu, omniProfile],
  "wheel-hub": [omniPatent, screwHoles, ...motorSources],
  "wheel-cap": [omniPatent],
  "motor-plates": motorSources,
  body: [...partSources, screwHoles],
  deck: partSources,
  top: [screwHoles],
  trim: [...partSources, screwHoles],
  "phone-holder": [{ title: "Phone sizes, side by side", url: "https://en.wikipedia.org/wiki/Comparison_of_Google_Pixel_smartphones" }],
};

export const roverThings: readonly Thing[] = [
  {
    id: "omni-wheel",
    name: "Omni wheel",
    about: "Rolls forwards like any wheel, and slides sideways on small rollers.",
    watch: "First the floor slides sideways and only the bottom roller turns. Then the whole wheel rolls along it.",
    simplified: "Four of the twelve rollers turn. The others stay still, and so do the pins.",
    left: "The three screws, the teeth on the motor's shaft, and how much the rollers grip.",
    order: ["stand", "plate", "motor", "motor-cap", "half-in", "pins", "roller-under", "roller-over", "half-out", "roller-ahead", "roller-behind", "rollers", "outer-cap", "track", "strip"],
    sources: [omniPatent, omniProfile, bambu, ...motorSources],
    make: omniWheel,
  },
  {
    id: "rover",
    name: "Printed rover",
    about: "A little space explorer on three omni wheels. The next ones down are its parts, ready to print.",
    watch: "Its sensor looks from side to side, then the back wheel goes round once without touching anything.",
    simplified: "Wires and most bolts are left out, the wheels are drawn plainer than they print, and a third battery box or a phone of another shape isn't checked.",
    left: "How strong it is, how well it grips, and anything a real print does that a drawing doesn't.",
    order: ["body", "motors", "plates", "motor-cells", "battery-door", "small-servo", "sensor-head", "sensor", "deck", "breadboard", "pico-cells", "top", "hood", "phone-holder", "roof", "side-left", "side-right", "wheels-front", "rollers-front", "caps-front", "wheel-back", "rollers-back", "cap-back", "phone"],
    sources: [...partSources, bambu, screwHoles, ...motorSources],
    own: true,
    make: rover,
  },
  ...prints.map(
    (print): Thing => ({
      id: `rover-${print.id}`,
      name: print.name,
      about: print.about,
      watch: `This is for the printer. ${print.times === 1 ? "Once" : "Three times"} is enough for one rover.`,
      simplified: "Nothing: this is the part as it prints.",
      left: "A test on a real printer. Nobody has printed it yet.",
      order: print.parts().map((part) => part.id),
      sources: sourcesOf[print.id] ?? [],
      own: true,
      make: () => printDesign(print),
    }),
  ),
];
