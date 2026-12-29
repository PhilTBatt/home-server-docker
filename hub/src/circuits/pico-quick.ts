import type { RP2040 } from "rp2040js";

const nanosPerCycle = 8;
const flashStart = 0x10000000;
const ramStart = 0x20000000;
const top = 0x80000000 | 0;

type Clock = { nanosCounter: number; nextAlarm: { nanos: number } | null; tick(nanos: number): void };

export function quickSteps(chip: RP2040, halted: () => boolean): (target: number, most: number) => number {
  const core = chip.core;
  const clock = chip.clock as unknown as Clock;
  const registers = new Int32Array(core.registers.buffer);
  const ram = chip.sram;
  const ramHalves = new Uint16Array(ram.buffer);
  const ramWords = new Int32Array(ram.buffer);
  const ramSize = ram.length;
  const flash = chip.flash;
  const flashHalves = chip.flash16;
  const flashWords = new Int32Array(flash.buffer);
  const flashSize = flash.length;
  const romHalves = new Uint16Array(chip.bootrom.buffer);
  const romWords = new Int32Array(chip.bootrom.buffer);
  const romSize = chip.bootrom.byteLength;

  function conditionHolds(condition: number, sign: number, carry: boolean, over: boolean, zero: number): boolean {
    switch (condition) {
      case 0: return zero === 0;
      case 1: return zero !== 0;
      case 2: return carry;
      case 3: return !carry;
      case 4: return sign < 0;
      case 5: return sign >= 0;
      case 6: return over;
      case 7: return !over;
      case 8: return carry && zero !== 0;
      case 9: return !carry || zero === 0;
      case 10: return sign < 0 === over;
      case 11: return sign < 0 !== over;
      case 12: return sign < 0 === over && zero !== 0;
      default: return sign < 0 !== over || zero === 0;
    }
  }

  function push(opcode: number): number {
    let words = 0;
    for (let bits = opcode & 0x1ff; bits !== 0; bits &= bits - 1) words += 1;
    const start = (registers[13] as number) - 4 * words;
    let at = start - ramStart;
    if (at < 0 || at + 36 > ramSize) return 0;
    at >>= 2;
    let cycles = 1;
    for (let one = 0; one < 8; one += 1) {
      if ((opcode & (1 << one)) === 0) continue;
      ramWords[at] = registers[one] as number;
      at += 1;
      cycles += 1;
    }
    if ((opcode & 0x100) !== 0) ramWords[at] = registers[14] as number;
    registers[13] = start;
    return cycles;
  }

  function pop(opcode: number, next: number): number {
    const from = (registers[13] as number) - ramStart;
    if (from < 0 || from + 36 > ramSize) return 0;
    let words = 0;
    for (let bits = opcode & 0xff; bits !== 0; bits &= bits - 1) words += 1;
    let at = from >> 2;
    const back = (opcode & 0x100) !== 0;
    const to = back ? (ramWords[at + words] as number) & ~1 : next;
    if (back && to >>> 28 === 15) return 0;
    for (let one = 0; one < 8; one += 1) {
      if ((opcode & (1 << one)) === 0) continue;
      registers[one] = ramWords[at] as number;
      at += 1;
    }
    registers[13] = (at << 2) + ramStart + (back ? 4 : 0);
    registers[15] = to;
    return back ? words + 3 : words + 1;
  }

  function many(opcode: number): number {
    const base = (opcode >> 8) & 7;
    const from = (registers[base] as number) - ramStart;
    if (from < 0 || from + 32 > ramSize || (from & 3) !== 0) return 0;
    const kept = (opcode & (1 << base)) !== 0;
    if (kept && (opcode & 0x800) === 0) return 0;
    const loads = (opcode & 0x800) !== 0;
    let at = from >> 2;
    let cycles = 1;
    for (let one = 0; one < 8; one += 1) {
      if ((opcode & (1 << one)) === 0) continue;
      if (loads) registers[one] = ramWords[at] as number;
      else ramWords[at] = registers[one] as number;
      at += 1;
      cycles += 1;
    }
    if (!kept) registers[base] = (at << 2) + ramStart;
    return cycles;
  }

  function cyclesUntil(nanos: number): number {
    return Math.max(0, Math.min(0x3fffffff, Math.floor(nanos / nanosPerCycle) - 1)) | 0;
  }

  return (target, most) => {
    let steps = 0;
    let now = clock.nanosCounter;
    let alarmAt = clock.nextAlarm?.nanos ?? Infinity;
    let room = cyclesUntil(Math.min(target, alarmAt) - now);
    let sign = core.N ? -1 : 0;
    let zero = core.Z ? 0 : 1;
    let carry = core.C;
    let over = core.V;
    let spent = 0;
    let urgent = core.interruptsUpdated;
    let code = flashHalves;
    let codeStart = flashStart;
    let codeSize = flashSize - 3;
    while (steps < most && now < target) {
      steps += 1;
      let cycles = 0;
      const next = (registers[15] as number) + 2;
      if (!urgent) {
        let place = ((next - 2) & ~1) - codeStart;
        if (place >>> 0 >= codeSize) {
          const pc = (next - 2) & ~1;
          if (pc >= flashStart && pc + 3 < flashStart + flashSize) {
            code = flashHalves;
            codeStart = flashStart;
            codeSize = flashSize - 3;
          } else if (pc >= ramStart && pc + 3 < ramStart + ramSize) {
            code = ramHalves;
            codeStart = ramStart;
            codeSize = ramSize - 3;
          } else {
            code = romHalves;
            codeStart = 0;
            codeSize = romSize - 3;
          }
          place = pc - codeStart;
        }
        if (place >>> 0 < codeSize) {
          const opcode = code[place >> 1] as number;
          const low = opcode & 7;
          const mid = (opcode >> 3) & 7;
          const high = (opcode >> 8) & 7;
          const five = (opcode >> 6) & 31;
          const eight = opcode & 0xff;
          let go = next;
          switch (opcode >> 11) {
            case 0: {
              const input = registers[mid] as number;
              sign = zero = registers[low] = input << five;
              if (five !== 0) carry = (input & (1 << (32 - five))) !== 0;
              cycles = 1;
              break;
            }
            case 1: {
              const input = registers[mid] as number;
              sign = zero = registers[low] = five === 0 ? 0 : (input >>> five) | 0;
              carry = ((input >>> (five === 0 ? 31 : five - 1)) & 1) !== 0;
              cycles = 1;
              break;
            }
            case 2: {
              const input = registers[mid] as number;
              sign = zero = registers[low] = input >> (five === 0 ? 31 : five);
              carry = ((input >>> (five === 0 ? 31 : five - 1)) & 1) !== 0;
              cycles = 1;
              break;
            }
            case 3: {
              const left = registers[mid] as number;
              const right = (opcode & 0x400) === 0 ? (registers[five & 7] as number) : five & 7;
              if ((opcode & 0x200) === 0) {
                sign = zero = (left + right) | 0;
                carry = (sign ^ top) < (left ^ top);
                over = ((left ^ sign) & (right ^ sign)) < 0;
              } else {
                sign = zero = (left - right) | 0;
                carry = (left ^ top) >= (right ^ top);
                over = ((left ^ right) & (left ^ sign)) < 0;
              }
              registers[low] = sign;
              cycles = 1;
              break;
            }
            case 4:
              sign = zero = registers[high] = eight;
              cycles = 1;
              break;
            case 5: {
              const left = registers[high] as number;
              const right = eight;
              sign = zero = (left - right) | 0;
              carry = (left ^ top) >= (right ^ top);
              over = ((left ^ right) & (left ^ sign)) < 0;
              cycles = 1;
              break;
            }
            case 6: {
              const left = registers[high] as number;
              const right = eight;
              sign = zero = (left + right) | 0;
              carry = (sign ^ top) < (left ^ top);
              over = ((left ^ sign) & (right ^ sign)) < 0;
              registers[high] = sign;
              cycles = 1;
              break;
            }
            case 7: {
              const left = registers[high] as number;
              const right = eight;
              sign = zero = (left - right) | 0;
              carry = (left ^ top) >= (right ^ top);
              over = ((left ^ right) & (left ^ sign)) < 0;
              registers[high] = sign;
              cycles = 1;
              break;
            }
            case 8: {
              if ((opcode & 0x400) === 0) {
                const left = registers[low] as number;
                const right = registers[mid] as number;
                cycles = 1;
                switch ((opcode >> 6) & 15) {
                  case 0: sign = zero = registers[low] = left & right; break;
                  case 1: sign = zero = registers[low] = left ^ right; break;
                  case 2: {
                    const by = right & 0xff;
                    if (by > 31) {
                      cycles = 0;
                      break;
                    }
                    sign = zero = registers[low] = left << by;
                    if (by !== 0) carry = (left & (1 << (32 - by))) !== 0;
                    break;
                  }
                  case 3: {
                    const by = right & 0xff;
                    if (by > 31) {
                      cycles = 0;
                      break;
                    }
                    sign = zero = registers[low] = (left >>> by) | 0;
                    if (by !== 0) carry = ((left >>> (by - 1)) & 1) !== 0;
                    break;
                  }
                  case 4: {
                    const by = right & 0xff;
                    if (by > 31) {
                      cycles = 0;
                      break;
                    }
                    sign = zero = registers[low] = left >> by;
                    if (by !== 0) carry = ((left >>> (by - 1)) & 1) !== 0;
                    break;
                  }
                  case 5: {
                    const sum = (left >>> 0) + (right >>> 0) + (carry ? 1 : 0);
                    sign = zero = sum | 0;
                    carry = sum > 0xffffffff;
                    over = ((left ^ sign) & (right ^ sign)) < 0;
                    registers[low] = sign;
                    break;
                  }
                  case 6: {
                    const gap = (left >>> 0) - (right >>> 0) - (carry ? 0 : 1);
                    sign = zero = gap | 0;
                    carry = gap >= 0;
                    over = ((left ^ right) & (left ^ sign)) < 0;
                    registers[low] = sign;
                    break;
                  }
                  case 8: sign = zero = left & right; break;
                  case 9: {
                    sign = zero = (0 - right) | 0;
                    carry = right === 0;
                    over = (right & sign) < 0;
                    registers[low] = sign;
                    break;
                  }
                  case 10: {
                    sign = zero = (left - right) | 0;
                    carry = (left ^ top) >= (right ^ top);
                    over = ((left ^ right) & (left ^ sign)) < 0;
                    break;
                  }
                  case 12: sign = zero = registers[low] = left | right; break;
                  case 13: sign = zero = registers[low] = Math.imul(left, right); break;
                  case 14: sign = zero = registers[low] = left & ~right; break;
                  case 15: sign = zero = registers[low] = ~right; break;
                  default: cycles = 0;
                }
                break;
              }
              const from = (opcode >> 3) & 15;
              const into = ((opcode >> 4) & 8) | low;
              if (from === 15 || into === 15) break;
              const right = registers[from] as number;
              const kind = (opcode >> 8) & 3;
              if (kind === 1) {
                const left = registers[into] as number;
                sign = zero = (left - right) | 0;
                carry = (left ^ top) >= (right ^ top);
                over = ((left ^ right) & (left ^ sign)) < 0;
                cycles = 1;
              } else if (kind === 3) {
                if (low !== 0) break;
                if ((opcode & 0x80) !== 0) {
                  if (from === 14) break;
                  registers[14] = next | 1;
                } else if (right >>> 28 === 15) break;
                go = right & ~1;
                cycles = 2;
              } else {
                const value = kind === 0 ? (registers[into] as number) + right : right;
                registers[into] = into === 13 ? value & ~3 : value;
                cycles = 1;
              }
              break;
            }
            case 9: {
              const address = ((next + 2) & ~3) + (eight << 2);
              const at = address - flashStart;
              if (at >= 0 && at < flashSize) registers[high] = flashWords[at >> 2] as number;
              else if (address >= ramStart && address < ramStart + ramSize) registers[high] = ramWords[(address - ramStart) >> 2] as number;
              else if (address < romSize) registers[high] = romWords[address >> 2] as number;
              else break;
              cycles = 2;
              break;
            }
            case 20:
              registers[high] = ((next + 2) & ~3) + (eight << 2);
              cycles = 1;
              break;
            case 21:
              registers[high] = (registers[13] as number) + (eight << 2);
              cycles = 1;
              break;
            case 22:
              cycles = 1;
              if (five < 2) registers[13] = ((registers[13] as number) + ((opcode & 0x7f) << 2)) & ~3;
              else if (five < 4) registers[13] = ((registers[13] as number) - ((opcode & 0x7f) << 2)) & ~3;
              else if (five === 8) registers[low] = ((registers[mid] as number) << 16) >> 16;
              else if (five === 9) registers[low] = ((registers[mid] as number) << 24) >> 24;
              else if (five === 10) registers[low] = (registers[mid] as number) & 0xffff;
              else if (five === 11) registers[low] = (registers[mid] as number) & 0xff;
              else cycles = five >= 16 && five < 24 ? push(opcode) : 0;
              break;
            case 23:
              if ((opcode & 0x600) === 0x400) {
                cycles = pop(opcode, next);
                go = registers[15] as number;
              }
              break;
            case 24:
            case 25:
              cycles = many(opcode);
              break;
            case 26:
            case 27: {
              const condition = (opcode >> 8) & 15;
              if (condition >= 14) break;
              const goes = conditionHolds(condition, sign, carry, over, zero);
              if (goes) go = next + 2 + ((eight << 24) >> 23);
              cycles = goes ? 2 : 1;
              break;
            }
            case 28:
              go = next + 2 + ((opcode << 21) >> 20);
              cycles = 2;
              break;
            case 30: {
              const second = code[(place >> 1) + 1] as number;
              if ((second & 0xd000) !== 0xd000) break;
              const away = (opcode >> 10) & 1;
              const first = 1 - (away ^ ((second >> 13) & 1));
              const other = 1 - (away ^ ((second >> 11) & 1));
              registers[14] = (next + 2) | 1;
              go = next + 2 + ((away === 1 ? 0xff000000 : 0) | (first << 23) | (other << 22) | ((opcode & 0x3ff) << 12) | ((second & 0x7ff) << 1));
              cycles = 3;
              break;
            }
            case 29:
            case 31: break;
            default: {
              const group = opcode >> 11;
              let way = 0;
              let address = 0;
              let one = low;
              if (group === 10 || group === 11) {
                way = (opcode >> 9) & 7;
                address = ((registers[(opcode >> 6) & 7] as number) + (registers[mid] as number)) | 0;
              } else if (group === 18 || group === 19) {
                way = group === 18 ? 0 : 4;
                address = ((registers[13] as number) + (eight << 2)) | 0;
                one = high;
              } else {
                const base = registers[mid] as number;
                switch (group) {
                  case 12: way = 0; address = (base + (five << 2)) | 0; break;
                  case 13: way = 4; address = (base + (five << 2)) | 0; break;
                  case 14: way = 2; address = (base + five) | 0; break;
                  case 15: way = 6; address = (base + five) | 0; break;
                  case 16: way = 1; address = (base + (five << 1)) | 0; break;
                  default: way = 5; address = (base + (five << 1)) | 0;
                }
              }
              const at = address - ramStart;
              if (at >= 0 && at < ramSize) {
                cycles = 2;
                switch (way) {
                  case 0:
                    if ((at & 3) === 0) ramWords[at >> 2] = registers[one] as number;
                    else cycles = 0;
                    break;
                  case 1:
                    if ((at & 1) === 0) ramHalves[at >> 1] = registers[one] as number;
                    else cycles = 0;
                    break;
                  case 2: ram[at] = registers[one] as number; break;
                  case 3: registers[one] = ((ram[at] as number) << 24) >> 24; break;
                  case 4:
                    if ((at & 3) === 0) registers[one] = ramWords[at >> 2] as number;
                    else cycles = 0;
                    break;
                  case 5:
                    if ((at & 1) === 0) registers[one] = ramHalves[at >> 1] as number;
                    else cycles = 0;
                    break;
                  case 6: registers[one] = ram[at] as number; break;
                  default:
                    if ((at & 1) === 0) registers[one] = ((ramHalves[at >> 1] as number) << 16) >> 16;
                    else cycles = 0;
                }
              } else if (address >= flashStart && address < flashStart + flashSize && way > 2) {
                const spot = address - flashStart;
                cycles = 2;
                switch (way) {
                  case 3: registers[one] = ((flash[spot] as number) << 24) >> 24; break;
                  case 4:
                    if ((spot & 3) === 0) registers[one] = flashWords[spot >> 2] as number;
                    else cycles = 0;
                    break;
                  case 5:
                    if ((spot & 1) === 0) registers[one] = flashHalves[spot >> 1] as number;
                    else cycles = 0;
                    break;
                  case 6: registers[one] = flash[spot] as number; break;
                  default:
                    if ((spot & 1) === 0) registers[one] = ((flashHalves[spot >> 1] as number) << 16) >> 16;
                    else cycles = 0;
                }
              }
            }
          }
          if (cycles !== 0) registers[15] = go;
        }
      }
      const known = cycles !== 0;
      if (known) {
        spent += cycles;
        if (spent < room) continue;
        const then = now + spent * nanosPerCycle;
        core.cycles += spent;
        spent = 0;
        if (then < alarmAt) {
          now = then;
          room = cyclesUntil(Math.min(target, alarmAt) - now);
          continue;
        }
        cycles = (then - now) / nanosPerCycle;
      }
      core.N = sign < 0;
      core.Z = zero === 0;
      core.C = carry;
      core.V = over;
      now += spent * nanosPerCycle;
      core.cycles += spent;
      spent = 0;
      clock.nanosCounter = now;
      if (!known) cycles = core.executeInstruction();
      clock.tick(cycles * nanosPerCycle);
      now = clock.nanosCounter;
      if (halted() || core.waiting) return steps;
      alarmAt = clock.nextAlarm?.nanos ?? Infinity;
      room = cyclesUntil(Math.min(target, alarmAt) - now);
      sign = core.N ? -1 : 0;
      zero = core.Z ? 0 : 1;
      carry = core.C;
      over = core.V;
      urgent = core.interruptsUpdated;
    }
    core.N = sign < 0;
    core.Z = zero === 0;
    core.C = carry;
    core.V = over;
    core.cycles += spent;
    clock.nanosCounter = now + spent * nanosPerCycle;
    return steps;
  };
}
