"""Render docs/AVISHKAR.pdf pages to PNG for the videos. Usage: python tools/video/render-deck.py <outDir>  (needs: pip install pymupdf)"""
import sys, os, fitz
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
d = fitz.open(os.path.join("docs", "AVISHKAR.pdf"))
for i, p in enumerate(d):
    p.get_pixmap(matrix=fitz.Matrix(1500 / p.rect.width, 1500 / p.rect.width)).save(os.path.join(out, f"p{i+1:02d}.png"))
print("rendered", len(d), "pages")
