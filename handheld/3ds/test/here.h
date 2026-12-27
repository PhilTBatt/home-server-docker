#pragma once

#include "../shared/app.h"

extern atomic_int here_wifi;
extern atomic_long here_clock_off;
extern atomic_int here_renewed;
extern atomic_int here_net_fails;
extern char here_gateway[16];

int here_png(const char *path, const canvas *over, const picture *under);
