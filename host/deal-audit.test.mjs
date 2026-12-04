import { test } from "node:test";
import assert from "node:assert/strict";
import { flags } from "./deal-audit.mjs";

const codes = (group, title, total = 10000) => flags(group, { id: "1", title, total }).map(([code]) => code);

const workstation = { id: "precision-5820", name: "Dell Precision 5820 workstation", group: "whole pc", guidePrice: 35000 };
const sff = { id: "optiplex-7080-sff", name: "OptiPlex 7080 SFF", group: "whole pc", guidePrice: 16000 };
const rdimm = { id: "ddr4-rdimm-32gb", name: "DDR4 server RDIMM 32GB stick", group: "ram", guidePrice: 12000 };
const laptopKit = { id: "ddr4-sodimm-2x16gb", name: "DDR4 laptop RAM 2x16GB", group: "ram", guidePrice: 12000 };
const desktopKit = { id: "ddr4-desktop-2x16gb", name: "DDR4 desktop RAM 2x16GB", group: "ram", guidePrice: 10000 };
const cpu = { id: "i5-9500", name: "Intel i5-9500 CPU", group: "cpu", guidePrice: 4000 };

test("spare parts in a whole PC search are flagged", () => {
  assert.deepEqual(codes(workstation, "Precision T5820 CPU air baffle shroud grey", 13000), ["part", "cheap"]);
  assert.deepEqual(codes(workstation, "Precision 5820 workstation 950W power supply PSU", 12000), ["part", "cheap"]);
  assert.deepEqual(codes(workstation, "T5820 desktop Quadro P1000 4GB graphics card", 12800), ["part", "cheap"]);
  assert.deepEqual(codes(sff, "OptiPlex 7080 SFF 200W PSU power supply", 9000), ["part"]);
});

test("a whole machine that names its parts isn't flagged as a part", () => {
  assert.deepEqual(codes(workstation, "Precision 5820 Xeon W-2135 32GB RAM 512GB SSD Quadro P2000 tower", 30000), []);
  assert.deepEqual(codes(sff, "OptiPlex 7080 SFF i5-10500 16GB RAM 256GB NVMe Windows 11", 15000), []);
});

test("the wrong RAM generation is flagged", () => {
  assert.ok(codes(rdimm, "32GB 4Rx4 PC3L-10600R server memory", 5300).includes("generation"));
  assert.ok(codes(rdimm, "32GB 8x4GB PC2-5300F DDR2 fully buffered", 5500).includes("generation"));
  assert.ok(!codes(rdimm, "32GB 2Rx4 PC4-2666V-R DDR4 RDIMM server memory", 6000).includes("generation"));
});

test("registered RAM in a desktop search is flagged, and the speed-letter form is caught", () => {
  assert.ok(codes(desktopKit, "32GB (2x16GB) DDR4 2400 ECC kit MTA18ASF2G72PDZ", 9900).includes("registered"));
  assert.ok(codes(desktopKit, "2x16GB DDR4 PC4-2400T-R server RAM", 8000).includes("registered"));
  assert.ok(!codes(desktopKit, "32GB (2x16GB) DDR4 PC4-2400T 288-pin non-ECC", 9000).includes("registered"));
});

test("unbuffered ECC isn't mistaken for registered", () => {
  assert.ok(!codes(desktopKit, "2x16GB DDR4 2400 ECC unbuffered UDIMM MTA18ASF2G72AZ", 9000).includes("registered"));
});

test("laptop and desktop RAM in the wrong search are flagged", () => {
  assert.ok(codes(desktopKit, "2x16GB DDR4 3200 SODIMM laptop RAM", 9000).includes("form"));
  assert.ok(codes(laptopKit, "2x16GB DDR4 3200 288-pin desktop RAM", 9000).includes("form"));
  assert.ok(!codes(laptopKit, "2x16GB DDR4 3200 SODIMM 260-pin", 9000).includes("form"));
});

test("kit sizes that don't match the search are flagged", () => {
  assert.ok(codes(laptopKit, "8GB DDR4-3200 SO-DIMM 260-pin non-ECC", 4500).includes("kit"));
  assert.ok(codes(desktopKit, "Vengeance 2x16GB (2x8GB) DDR4 2133", 9300).includes("sizes"));
  assert.ok(codes(desktopKit, "16GB kit (2x8GB) DDR4 2666 desktop", 5000).includes("kit"));
  assert.ok(codes(desktopKit, "16GB DDR4 2666 desktop stick", 4000).includes("kit"));
  assert.deepEqual(codes(desktopKit, "Kingston 32GB (2x16GB) DDR4 PC4-2400T 288-pin non-ECC", 9000), []);
  assert.deepEqual(codes(desktopKit, "16GB pair DDR4 3200 desktop 288-pin", 9000), []);
});

test("CPU listings for the wrong model or with trouble words are flagged", () => {
  assert.ok(codes(cpu, "Intel Core i5-9400 6 core LGA1151", 3000).includes("model"));
  assert.ok(codes(cpu, "Intel Core i5-9500T LGA1151", 3000).includes("model"));
  assert.ok(codes(cpu, "Intel i5-9500 QS engineering sample", 2000).includes("cpu"));
  assert.deepEqual(codes(cpu, "Intel Core i5-9500 3.0GHz 6 core LGA1151 SRF4B tested", 3000), []);
});

test("other groups only get the very cheap check", () => {
  const ssd = { id: "nvme-1tb", name: "NVMe 1TB", group: "storage", guidePrice: 6000 };
  assert.deepEqual(codes(ssd, "1TB NVMe M.2 SSD", 2000), ["cheap"]);
  assert.deepEqual(codes(ssd, "1TB NVMe M.2 SSD", 5000), []);
});

test("a search with no guide price never gets the cheap check", () => {
  assert.deepEqual(codes({ id: "x", name: "x", group: "storage", guidePrice: null }, "anything", 100), []);
});
