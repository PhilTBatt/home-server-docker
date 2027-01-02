const light = (id, colour, pin, at, number) => ({
  parts: [{ id: `r${number}`, kind: "resistor", at: [`b${at}`, `b${at + 4}`], value: 330 }, { id, kind: "led", at: [`c${at + 4}`, `c${at + 6}`], colour }],
  wires: [{ id: `w${number * 2 - 1}`, from: `a${pin}`, to: `a${at}`, colour: { red: "red", yellow: "yellow", green: "green" }[colour] ?? "blue" }, { id: `w${number * 2}`, from: `a${at + 6}`, to: `tn${at + 6}`, colour: "black" }],
});

const trafficCode = `from machine import Pin
import time

red = Pin(13, Pin.OUT)
amber = Pin(12, Pin.OUT)
green = Pin(11, Pin.OUT)
button = Pin(16, Pin.IN, Pin.PULL_UP)


def show(r, a, g, ms):
    red.value(r)
    amber.value(a)
    green.value(g)
    until = time.ticks_add(time.ticks_ms(), ms)
    while time.ticks_diff(until, time.ticks_ms()) > 0:
        if g and button.value() == 0:
            print("somebody wants to cross")
            return
        time.sleep_ms(10)


while True:
    print("stop")
    show(1, 0, 0, 2500)
    print("get ready")
    show(1, 1, 0, 900)
    print("go")
    show(0, 0, 1, 4000)
    print("slow down")
    show(0, 1, 0, 1200)
`;

const reactionGame = `def page(top, middle, low=""):
    screen.fill(0)
    screen.rect(0, 0, 128, 64, 1)
    for row, words in ((8, top), (28, middle), (46, low)):
        screen.text(words, 64 - len(words) * 4, row)
    show()


light = Pin(16, Pin.OUT)
button = Pin(14, Pin.IN, Pin.PULL_UP)
best = None


def let_go():
    while button.value() == 0:
        time.sleep_ms(5)


while True:
    light.off()
    page("Reaction game", "Wait for the", "green light")
    let_go()
    until = time.ticks_add(time.ticks_ms(), random.randint(1500, 4000))
    early = False
    while time.ticks_diff(until, time.ticks_ms()) > 0:
        if button.value() == 0:
            early = True
            break
        time.sleep_ms(2)
    if early:
        page("Too soon!", "Let go and", "try again")
        print("too soon")
        time.sleep_ms(1200)
        continue
    light.on()
    lit = time.ticks_ms()
    while button.value() == 1:
        time.sleep_ms(1)
    took = time.ticks_diff(time.ticks_ms(), lit)
    light.off()
    best = took if best is None else min(best, took)
    print(took, "ms, best", best)
    page("You took", str(took) + " ms", "best " + str(best))
    time.sleep_ms(2200)
`;

export function trafficLight(pico) {
  const lights = [light("led1", "red", 17, 26, 1), light("led2", "yellow", 16, 36, 2), light("led3", "green", 15, 46, 3)];
  return {
    v: 1,
    board: "full",
    parts: [pico, ...lights.flatMap((one) => one.parts), { id: "btn1", kind: "button", at: ["e56", "e58", "f56", "f58"] }],
    wires: [{ id: "w10", from: "b18", to: "tn18", colour: "black" }, ...lights.flatMap((one) => one.wires), { id: "w11", from: "j20", to: "j56", colour: "blue" }, { id: "w12", from: "a58", to: "tn58", colour: "black" }],
    code: trafficCode,
  };
}

export function reactionTimer(screen, button) {
  const driver = screen.code.split("\ncount = 0")[0].replace("import framebuf\n", "import framebuf\nimport random\n").trimEnd();
  const free = (wire, index) => ({ ...wire, id: `w${index + 20}` });
  return {
    v: 1,
    board: "full",
    parts: [...screen.parts, { id: "btn1", kind: "button", at: ["e42", "e44", "f42", "f44"] }, { id: "r1", kind: "resistor", at: ["i20", "i24"], value: 330 }, { ...button.parts.find((one) => one.kind === "led"), id: "led1" }],
    wires: [...screen.wires, ...[{ from: "a19", to: "a42", colour: "yellow" }, { from: "j44", to: "bn44", colour: "black" }, { from: "j26", to: "bn26", colour: "black" }].map(free)],
    code: `${driver}\n\n\n${reactionGame}`,
  };
}
