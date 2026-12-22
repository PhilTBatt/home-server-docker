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
