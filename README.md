# Local PDF Editor

A 100% offline, browser-based PDF editor powered by `pdf-lib` and `pdfjs-dist`.

## Setup

```bash
npm install
```

## Launch

On Windows, double-click `launch.bat` or run:

```bash
python -m http.server 8766
```

Then open `http://127.0.0.1:8766/` in your browser.

## Features

- Page navigation, reordering (move up / move down), rotation (90° increments), and deletion
- Add text overlays with configurable size and color
- Draw opaque black redaction boxes
- Draw and embed PNG signatures
- Export edited PDF locally with zero external network requests

## Testing

```bash
npm test
```
