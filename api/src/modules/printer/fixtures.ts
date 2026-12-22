export const recorded = false;

export const toRecord: readonly string[] = [
  "The whole first report after pushall, idle, with the serial and any address blanked: every field name and the type of each value",
  "The get_version reply: the module list, and which entry carries the firmware version",
  "Five minutes of the partial reports during a print: which fields arrive on their own, and how often",
  "The reports around a print starting: each gcode_state and stg_cur value in order, from PREPARE to the first layer",
  "The reports at a print finishing, and at one stopped from the printer's screen: gcode_state, print_error, mc_percent, mc_remaining_time",
  "Any report where mc_percent, mc_remaining_time, layer_num, total_layer_num, nozzle_temper or bed_temper reads 0 in the middle of a print",
  "The external spool (vt_tray) with a Bambu spool and with another make: tray_type, tray_color, remain, tag_uid, tray_uuid",
  "The light: lights_report before and after the light is switched, and the reply to ledctrl",
  "While bound to the cloud: the reply to pause (sent to an idle printer), the hms entry that follows, and whether the light command is answered with result success",
  "In LAN Only without Developer Mode: the same two replies",
  "In LAN Only with Developer Mode: the replies to pause, resume, print_speed and project_file, each with its sequence_id",
  "An hms entry and a print_error from a real fault (take the build plate off and start a print), as the two numbers the printer sends",
  "The certificate the printer shows on 8883: whether its common name is the serial, and that its SHA-256 stays the same after a restart and after a firmware update",
  "Whether the printer answers PINGREQ, and what it does with a second local connection",
  "From a file sliced for the A1 in Bambu Studio: Metadata/slice_info.config as it is, to check printer_model_id, prediction, weight and the filament lines",
  "Whether the certificate the printer shows on FTPS port 990 has the same public key as the one on 8883, and what curl prints for a refused login",
  "After a print started from the hub: the reply to project_file, and whether the file is still on the card's root afterwards",
];

export const verificationHms = { attr: 0x05000500, code: 0x00010007 };
export const refusedReply = { result: "fail", reason: "mqtt message verify failed" };
export const acceptedReply = { result: "success", reason: "" };
export const cancelledError = 0x0300400c;
export const unreadableFileError = 0x05004003;
export const cloggedError = 0x03004006;
export const cloggedHms = { attr: 0x03001a00, code: 0x00020002 };

export const fullReport: Record<string, unknown> = {
  command: "push_status",
  msg: 0,
  sequence_id: "0",
  gcode_state: "IDLE",
  stg_cur: -1,
  stg: [],
  mc_percent: 0,
  mc_remaining_time: 0,
  mc_print_stage: "1",
  mc_print_sub_stage: 0,
  mc_print_error_code: "0",
  print_error: 0,
  layer_num: 0,
  total_layer_num: 0,
  subtask_name: "",
  gcode_file: "",
  print_type: "idle",
  project_id: "0",
  profile_id: "0",
  task_id: "0",
  subtask_id: "0",
  nozzle_temper: 24.5,
  nozzle_target_temper: 0,
  bed_temper: 23.1,
  bed_target_temper: 0,
  nozzle_diameter: "0.4",
  nozzle_type: "stainless_steel",
  spd_lvl: 2,
  spd_mag: 100,
  cooling_fan_speed: "0",
  heatbreak_fan_speed: "0",
  big_fan1_speed: "0",
  big_fan2_speed: "0",
  fan_gear: 0,
  wifi_signal: "-48dBm",
  sdcard: true,
  home_flag: 0,
  hw_switch_state: 0,
  lifecycle: "product",
  force_upgrade: false,
  gcode_start_time: "0",
  gcode_file_prepare_percent: "0",
  queue_number: 0,
  hms: [],
  lights_report: [{ node: "chamber_light", mode: "on" }],
  ipcam: { ipcam_dev: "1", ipcam_record: "enable", timelapse: "disable", resolution: "", tutk_server: "disable", mode_bits: 3 },
  online: { ahb: false, rfid: false, version: 7 },
  upgrade_state: { status: "IDLE", progress: "", message: "", new_version_state: 2, ota_new_version_number: "" },
  upload: { status: "idle", progress: 0, message: "" },
  net: { conf: 0, info: [] },
  ams: {
    ams: [
      {
        id: "0",
        humidity: "4",
        temp: "0.0",
        tray: [
          { id: "0", tray_type: "PLA", tray_sub_brands: "PLA Basic", tray_color: "00AE42FF", tray_uuid: "5A3F2C1B9E8D4C7AA1B2C3D4E5F60718", tag_uid: "A1B2C3D400000100", remain: 82, tray_weight: "1000", nozzle_temp_min: "190", nozzle_temp_max: "230" },
          { id: "1", tray_type: "PETG", tray_sub_brands: "", tray_color: "F5F5F5FF", tray_uuid: "00000000000000000000000000000000", tag_uid: "0000000000000000", remain: -1, tray_weight: "0", nozzle_temp_min: "220", nozzle_temp_max: "260" },
          { id: "2" },
          { id: "3" },
        ],
      },
    ],
    ams_exist_bits: "1",
    tray_exist_bits: "3",
    tray_now: "255",
    tray_pre: "255",
    tray_tar: "255",
    version: 3,
  },
  vt_tray: { id: "254", tray_type: "PLA", tray_sub_brands: "", tray_color: "161616FF", tray_uuid: "00000000000000000000000000000000", tag_uid: "0000000000000000", remain: 0, tray_weight: "0", nozzle_temp_min: "190", nozzle_temp_max: "240", k: 0.02, n: 1 },
};

export const versionModules: Record<string, unknown>[] = [
  { name: "ota", project_name: "N2S", sw_ver: "01.09.00.00", hw_ver: "OTA", sn: "" },
  { name: "esp32", project_name: "N2S", sw_ver: "01.11.33.52", hw_ver: "AP05", sn: "" },
  { name: "mc", project_name: "N2S", sw_ver: "00.00.31.60", hw_ver: "MC02", sn: "" },
  { name: "th", project_name: "N2S", sw_ver: "00.00.08.22", hw_ver: "TH01", sn: "" },
];

export type ScriptKind = "finish" | "fail";

export function printScript(kind: ScriptKind, name: string, layers = 5, minutes = 50): Record<string, unknown>[] {
  const steps: Record<string, unknown>[] = [
    { gcode_state: "PREPARE", subtask_name: name, gcode_file: `${name}.gcode.3mf`, print_type: "local", mc_percent: 0, mc_remaining_time: minutes, layer_num: 0, total_layer_num: layers, print_error: 0, hms: [] },
    { gcode_state: "RUNNING", stg_cur: 2, bed_target_temper: 60, bed_temper: 31.2 },
    { stg_cur: 7, nozzle_target_temper: 220, nozzle_temper: 118.4, bed_temper: 58.9 },
    { stg_cur: 1, nozzle_temper: 219.6, bed_temper: 60 },
    { stg_cur: 14 },
  ];
  const failAt = Math.ceil(layers / 2);
  for (let layer = 1; layer <= layers; layer++) {
    const percent = Math.min(99, Math.round((layer / layers) * 100));
    steps.push({ stg_cur: 0, layer_num: layer, mc_percent: percent, mc_remaining_time: Math.max(1, Math.round(minutes * (1 - layer / layers))), nozzle_temper: 220 });
    if (kind === "fail" && layer === failAt) {
      steps.push({ gcode_state: "FAILED", print_error: cloggedError, hms: [cloggedHms], nozzle_target_temper: 0, bed_target_temper: 0 });
      return steps;
    }
  }
  steps.push({ gcode_state: "FINISH", stg_cur: -1, mc_percent: 100, mc_remaining_time: 0, nozzle_target_temper: 0, bed_target_temper: 0, print_type: "idle" });
  return steps;
}

export const nonsenseZeros: Record<string, unknown> = { mc_percent: 0, mc_remaining_time: 0, layer_num: 0, total_layer_num: 0, nozzle_temper: 0, bed_temper: 0 };

export const cameraPictures: readonly string[] = [
  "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",
];

export function cameraPicture(index: number): Buffer {
  return Buffer.from(cameraPictures[((index % cameraPictures.length) + cameraPictures.length) % cameraPictures.length], "base64");
}
