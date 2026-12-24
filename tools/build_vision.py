#!/usr/bin/env python3
"""Vendor MediaPipe Face Landmarker so it runs offline, even from file://.

usage: build_vision.py NPM_PACKAGE_DIR FACE_LANDMARKER_TASK
  npm pack @mediapipe/tasks-vision@1.5.0 && tar xzf mediapipe-tasks-vision-1.5.0.tgz
  curl -LO https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
"""
import base64, gzip, shutil, sys
from pathlib import Path

pkg, task = Path(sys.argv[1]), Path(sys.argv[2])
out = Path('web/vision')
out.mkdir(parents=True, exist_ok=True)

code = (pkg / 'vision_bundle.cjs').read_text()
log_url = 'https://odml.pa.googleapis.com/v1/log'
assert log_url in code, 'usage-logging URL moved: check the new bundle'
code = code.replace(log_url, 'data:,')          # no usage logging
code = code.split('//# sourceMappingURL')[0]
(out / 'vision_bundle.js').write_text(
    '/* @mediapipe/tasks-vision 1.5.0 (Apache-2.0, Google), usage logging removed. */\n'
    '(function(){var module={exports:{}},exports=module.exports;\n' + code + '\nwindow.MPVision=module.exports;})();\n')

def packed(path):
    return base64.b64encode(gzip.compress(path.read_bytes(), 9, mtime=0)).decode()

(out / 'vision_data.js').write_text('window.VISION_DATA={loader:"%s",wasm:"%s",model:"%s"};\n' % (
    packed(pkg / 'wasm/vision_wasm_internal.js'), packed(pkg / 'wasm/vision_wasm_internal.wasm'), packed(task)))
shutil.copy(pkg / 'LICENSE', out / 'LICENSE')
