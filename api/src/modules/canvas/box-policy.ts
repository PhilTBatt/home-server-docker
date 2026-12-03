export const sandboxPolicy = {
  "version": 1,
  "box": {
    "width": 1200,
    "height": 540
  },
  "mostHtmlBytes": 204800,
  "iframe": {
    "sandbox": "allow-scripts",
    "allow": "",
    "referrerpolicy": "no-referrer",
    "csp": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types 'none'"
  },
  "sandboxHeaders": {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types 'none'; frame-ancestors {hub}; sandbox allow-scripts",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-DNS-Prefetch-Control": "off",
    "Cache-Control": "no-store",
    "Cross-Origin-Resource-Policy": "same-site",
    "Permissions-Policy": "accelerometer=(), ambient-light-sensor=(), autoplay=(), bluetooth=(), camera=(), clipboard-read=(), clipboard-write=(), display-capture=(), encrypted-media=(), fullscreen=(), gamepad=(), geolocation=(), gyroscope=(), hid=(), idle-detection=(), magnetometer=(), microphone=(), midi=(), payment=(), picture-in-picture=(), publickey-credentials-get=(), screen-wake-lock=(), serial=(), usb=(), web-share=(), xr-spatial-tracking=()"
  },
  "wallFrameSrc": "frame-src {sandbox}",
  "messages": {
    "types": [
      "answered",
      "done",
      "next"
    ],
    "mostValueLength": 16,
    "valueCharacters": "A-Z a-z 0-9 space . , : % + _ -",
    "mostDropped": 20,
    "most": 10,
    "perMs": 10000
  },
  "limits": {
    "movingLayers": 9,
    "movingLayersReduced": 0,
    "domNodes": 1500,
    "heapBytes": 33554432,
    "busyShare": 0.5,
    "cpuSlowdown": 4,
    "smallestTextPx": 18,
    "contrast": 4.5,
    "fastForwardMs": 600000,
    "fastClock": 200
  }
} as const;
