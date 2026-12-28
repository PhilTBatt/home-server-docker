import type { MotorId } from "./parts.js";

export const motorSources: Readonly<Record<MotorId, string>> = {
  sg90: "https://tams.informatik.uni-hamburg.de/lehre/2023ss/vorlesung/es/doc/sg90.pdf",
  mg90s: "https://cdn.shopify.com/s/files/1/1509/1638/files/MG90S_Micro_Servo_Datenblatt_AZ-Delivery_Vertriebs_GmbH.pdf",
  fs90r: "https://www.mouser.com/datasheet/2/737/FS90R_V2_0_specs-1915423.pdf",
  tt: "https://www.adafruit.com/product/3777",
};
export const plaSource = "https://cdn.shopify.com/s/files/1/0380/5149/files/Bambu_PLA_Basic_Technical_Data_Sheet.pdf";
export const plaAlso = "https://www.matterhackers.com/r/xFvGl8";
export const picoSource = "https://datasheets.raspberrypi.com/pico/pico-product-brief.pdf";
export const omniSource = "https://ozrobotics.com/shop/plastic-omni-wheel-for-lego-nxt-and-servo-motor-14135/";
export const echoSource = "https://cdn.sparkfun.com/assets/a/8/9/c/a/HC-SR04-33_Datasheet.pdf";
export const pulseSources = { wide: "https://docs.m5stack.com/en/accessory/SG90_Servo", narrow: motorSources.sg90 };
