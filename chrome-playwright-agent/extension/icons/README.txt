Drop PNG icons here named icon16.png, icon48.png, icon128.png.

For a quick start you can leave this folder empty — Chrome will fall back to a
default placeholder icon. The manifest references these paths but Chrome won't
fail to load the extension if the files are missing.

To generate quick placeholder icons:

  # macOS / Linux (ImageMagick installed):
  convert -size 128x128 xc:#6366f1 -gravity center -pointsize 48 \
    -fill white -annotate +0+0 "PW" icon128.png
  convert icon128.png -resize 48x48 icon48.png
  convert icon128.png -resize 16x16 icon16.png
