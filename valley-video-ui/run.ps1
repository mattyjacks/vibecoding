# Valley Video UI - localhost only, wraps ComfyUI Wan 2.2 at 127.0.0.1:8188
# Start ComfyUI first if it is not running, then run this and open
# http://127.0.0.1:8777
Set-Location $PSScriptRoot
py -3.13 app.py
