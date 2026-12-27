#include "picture.h"

#include <setjmp.h>
#include <stddef.h>
#include <stdio.h>

#include <jpeglib.h>

typedef struct {
  struct jpeg_error_mgr base;
  jmp_buf back;
} trouble_mgr;

static void give_up(j_common_ptr info) {
  longjmp(((trouble_mgr *)info->err)->back, 1);
}

static void quiet(j_common_ptr info, int level) {
  if (level < 0) info->err->num_warnings++;
}

int picture_read(picture *into, const unsigned char *data, int size, int eighths) {
  struct jpeg_decompress_struct jpeg;
  trouble_mgr mgr;
  static _Thread_local unsigned char row[PICTURE_SPAN * 3];
  if (size < 4 || data[0] != 0xff || data[1] != 0xd8) return 0;
  jpeg.err = jpeg_std_error(&mgr.base);
  mgr.base.error_exit = give_up;
  mgr.base.emit_message = quiet;
  jpeg_create_decompress(&jpeg);
  if (setjmp(mgr.back)) {
    jpeg_destroy_decompress(&jpeg);
    return 0;
  }
  jpeg_mem_src(&jpeg, data, (unsigned long)size);
  jpeg_read_header(&jpeg, TRUE);
  if (jpeg.image_width > 1600 || jpeg.image_height > 1600 || jpeg.progressive_mode) longjmp(mgr.back, 1);
  jpeg.scale_denom = 8;
  jpeg.scale_num = (unsigned)eighths;
  jpeg_calc_output_dimensions(&jpeg);
  while (jpeg.scale_num > 1 && (jpeg.output_width > PICTURE_SPAN || jpeg.output_height > PICTURE_TALL)) {
    jpeg.scale_num--;
    jpeg_calc_output_dimensions(&jpeg);
  }
  jpeg.out_color_space = JCS_RGB;
  jpeg.dct_method = JDCT_IFAST;
  jpeg.do_fancy_upsampling = FALSE;
  jpeg.dither_mode = JDITHER_NONE;
  jpeg_start_decompress(&jpeg);
  if (jpeg.output_width > PICTURE_SPAN || jpeg.output_height > PICTURE_TALL || jpeg.output_components != 3) longjmp(mgr.back, 1);
  while (jpeg.output_scanline < jpeg.output_height) {
    uint16_t *to = into->dots + (size_t)jpeg.output_scanline * PICTURE_SPAN;
    JSAMPROW rows = row;
    jpeg_read_scanlines(&jpeg, &rows, 1);
    const unsigned char *from = row;
    for (unsigned x = 0; x < jpeg.output_width; x++, from += 3) *to++ = (uint16_t)((from[0] >> 3) << 11 | (from[1] >> 2) << 5 | from[2] >> 3);
  }
  into->wide = (int)jpeg.output_width;
  into->tall = (int)jpeg.output_height;
  int whole = mgr.base.num_warnings == 0;
  jpeg_finish_decompress(&jpeg);
  jpeg_destroy_decompress(&jpeg);
  return whole;
}

fitted picture_fit(int wide, int tall, int across, int down) {
  float by_width = (float)across / (float)wide, by_height = (float)down / (float)tall;
  int fill = wide * 5 >= tall * 6;
  float scale = (by_width > by_height) == fill ? by_width : by_height;
  fitted f = { .wide = (float)wide, .tall = (float)tall, .across = (float)wide * scale, .down = (float)tall * scale };
  if (f.across > (float)across) {
    f.wide = (float)across / scale;
    f.left = ((float)wide - f.wide) / 2;
    f.across = (float)across;
  }
  if (f.down > (float)down) {
    f.tall = (float)down / scale;
    f.top = ((float)tall - f.tall) / 2;
    f.down = (float)down;
  }
  f.x = ((float)across - f.across) / 2;
  f.y = ((float)down - f.down) / 2;
  return f;
}

int picture_step(int eighths, int spent_ms, int aim_ms, int most, int *streak) {
  if (spent_ms > aim_ms) *streak = *streak < 0 ? 1 : *streak + 1;
  else if (spent_ms * 5 < aim_ms * 2) *streak = *streak > 0 ? -1 : *streak - 1;
  else *streak = 0;
  if (*streak >= 6 && eighths > EIGHTHS_LEAST) {
    *streak = 0;
    return eighths - 1;
  }
  if (*streak <= -40 && eighths < most) {
    *streak = 0;
    return eighths + 1;
  }
  return eighths;
}
